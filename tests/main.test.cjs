const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { spawnSync } = require("node:child_process");
const { test } = require("node:test");

const source = fs.readFileSync(path.join(__dirname, "..", "main.js"), "utf8");
// Pot obtains the entry function by evaluating the bundled main.js.
const recognize = vm.runInNewContext(source + "\nrecognize");
const missing = "No such file or directory (os error 2)";
const success = { status: 0, stdout: "log\n__POT_APP_OCR_RESULT_START__\nrecognized\n__POT_APP_OCR_RESULT_END__\nlog", stderr: "" };
const pluginDir = "/test/plugin";
const cacheDir = "/test/cache";

function fixture(osType, run, readTextFile = async () => "main.py") {
    const calls = [];
    const reads = [];
    return {
        calls, reads,
        invoke: (config = {}) => recognize("", "auto", {
            config,
            utils: {
                osType, pluginDir, cacheDir,
                run: (cmd, args) => {
                    calls.push([cmd, Array.from(args)]);
                    return run(cmd, args);
                },
                readTextFile: (file) => {
                    reads.push(file);
                    return readTextFile(file);
                },
            },
        }),
    };
}

test("existing PATH uses uv once and preserves GPU dependency group and output parsing", async () => {
    const f = fixture("Darwin", async () => success);
    assert.equal(await f.invoke({ engine: "onnxruntime", backend: "cuda", ocr: "PP-OCRv4" }), "recognized");
    assert.deepEqual(f.calls, [["uv", ["run", "--group", "onnxruntime-gpu", "/test/plugin/main.py", "onnxruntime", "PP-OCRv4", "cuda", "/test/cache/pot_screenshot_cut.png"]]]);
    assert.deepEqual(f.reads, []);
});

for (const osType of ["Darwin", "Linux"]) {
    test(osType + ": missing PATH falls back to actual HOME/.local/bin/uv", async () => {
        const f = fixture(osType, async (cmd, args) => {
            if (cmd === "uv") throw missing;
            if (cmd === "/usr/bin/printenv") {
                assert.deepEqual(Array.from(args), ["HOME"]);
                return { status: 0, stdout: "/users/with spaces\n", stderr: "" };
            }
            assert.equal(cmd, "/users/with spaces/.local/bin/uv");
            return success;
        });
        assert.equal(await f.invoke(), "recognized");
        assert.deepEqual(f.calls.map(x => x[0]), ["uv", "/usr/bin/printenv", "/users/with spaces/.local/bin/uv"]);
        assert.deepEqual(f.reads, ["/test/plugin/main.py"]);
        assert.deepEqual(f.calls[0][1], f.calls[2][1]);
    });
}

test("Mac: fallback proceeds to the known Homebrew executable if standalone uv is absent", async () => {
    const f = fixture("Darwin", async cmd => {
        if (cmd === "/usr/bin/printenv") return { status: 0, stdout: "/Users/test\n", stderr: "" };
        if (cmd === "/opt/homebrew/bin/uv") return success;
        throw missing;
    });
    assert.equal(await f.invoke(), "recognized");
    assert.deepEqual(f.calls.map(x => x[0]), ["uv", "/usr/bin/printenv", "/Users/test/.local/bin/uv", "/opt/homebrew/bin/uv"]);
});

test("Windows: explicit absolute executable path containing spaces is passed literally", async () => {
    const chosen = "C:\\Program Files\\uv\\uv.exe";
    const f = fixture("Windows_NT", async cmd => {
        assert.equal(cmd, chosen);
        return success;
    });
    assert.equal(await f.invoke({ uv_path: chosen }), "recognized");
    assert.equal(f.calls.length, 1);
    assert.deepEqual(f.reads, []);
});

test("explicit POSIX path works without automatic fallback", async () => {
    const chosen = "/custom dir/uv";
    const f = fixture("Linux", async cmd => {
        assert.equal(cmd, chosen);
        return success;
    });
    assert.equal(await f.invoke({ uv_path: chosen }), "recognized");
    assert.equal(f.calls.length, 1);
});

test("relative or quoted override is rejected before invoking anything", async () => {
    for (const selected of ["uv.exe", '"C:\\Program Files\\uv\\uv.exe"']) {
        const f = fixture("Windows_NT", async () => success);
        await assert.rejects(f.invoke({ uv_path: selected }), /absolute executable path/);
        assert.deepEqual(f.calls, []);
    }
});

test("Windows missing PATH does not guess a user directory or invoke a shell", async () => {
    const f = fixture("Windows_NT", async () => { throw missing; });
    await assert.rejects(f.invoke(), /Cannot launch uv from Pot.*os error 2.*UV Path/);
    assert.deepEqual(f.calls.map(x => x[0]), ["uv"]);
    assert.deepEqual(f.reads, ["/test/plugin/main.py"]);
});

test("explicit missing path is not silently replaced by another executable", async () => {
    const f = fixture("Darwin", async () => { throw missing; });
    await assert.rejects(f.invoke({ uv_path: "/wrong/uv" }), /Cannot launch uv from Pot/);
    assert.deepEqual(f.calls.map(x => x[0]), ["/wrong/uv"]);
});

test("missing plugin cwd/entry is reported before executable fallback", async () => {
    const f = fixture("Darwin", async () => { throw missing; }, async () => { throw missing; });
    await assert.rejects(f.invoke(), /Cannot read the plugin's main.py.*os error 2/);
    assert.deepEqual(f.calls.map(x => x[0]), ["uv"]);
});

test("permission errors are not treated as PATH misses", async () => {
    const denied = "Permission denied (os error 13)";
    const f = fixture("Linux", async () => { throw denied; });
    await assert.rejects(f.invoke(), e => e === denied);
    assert.deepEqual(f.calls.map(x => x[0]), ["uv"]);
});

test("nonzero uv result is propagated without rerunning OCR", async () => {
    const f = fixture("Linux", async () => ({ status: 1, stderr: "Dependency resolution failed", stdout: "" }));
    await assert.rejects(f.invoke(), /Dependency resolution failed/);
    assert.deepEqual(f.calls.map(x => x[0]), ["uv"]);
});

test("once fallback executable starts, its nonzero result also stops retries", async () => {
    const f = fixture("Darwin", async cmd => {
        if (cmd === "uv") throw missing;
        if (cmd === "/usr/bin/printenv") return { status: 0, stdout: "/Users/test\n", stderr: "" };
        return { status: 2, stderr: "OCR failed", stdout: "" };
    });
    await assert.rejects(f.invoke(), /OCR failed/);
    assert.deepEqual(f.calls.map(x => x[0]), ["uv", "/usr/bin/printenv", "/Users/test/.local/bin/uv"]);
});

test("all fallback candidates absent preserves original spawn error", async () => {
    const f = fixture("Darwin", async cmd => {
        if (cmd === "/usr/bin/printenv") return { status: 1, stdout: "", stderr: "" };
        throw missing;
    });
    await assert.rejects(f.invoke(), /Cannot launch uv from Pot.*os error 2/);
    assert.deepEqual(f.calls.map(x => x[0]), ["uv", "/usr/bin/printenv", "/opt/homebrew/bin/uv", "/usr/local/bin/uv"]);
});

// Run a real child process, with Pot's known cwd and deliberately stripped PATH.
// The shim exercises executable lookup only; it never downloads a model.
test("POSIX process fixture: GUI-style PATH cannot find uv, absolute HOME fallback runs it once", { skip: process.platform === "win32" || !fs.existsSync("/usr/bin/printenv") }, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pot-uv-test-"));
    try {
        const homeDir = path.join(dir, "home with spaces");
        const bin = path.join(homeDir, ".local", "bin");
        const emptyPath = path.join(dir, "empty-path");
        const cwd = path.join(dir, "plugin");
        const cache = path.join(dir, "cache");
        for (const p of [bin, emptyPath, cwd, cache]) fs.mkdirSync(p, { recursive: true });
        fs.writeFileSync(path.join(cwd, "main.py"), "# fixture");
        const uv = path.join(bin, "uv");
        fs.writeFileSync(uv, "#!/bin/sh\nprintf '__POT_APP_OCR_RESULT_START__\\nrecognized\\n__POT_APP_OCR_RESULT_END__\\n'\n", { mode: 0o755 });
        const commands = [];
        const env = { ...process.env, PATH: emptyPath, HOME: homeDir };
        const opts = {
            config: {},
            utils: {
                osType: process.platform === "darwin" ? "Darwin" : "Linux",
                pluginDir: cwd, cacheDir: cache,
                run: async (cmd, args) => {
                    commands.push(cmd);
                    const child = spawnSync(cmd, Array.from(args), { cwd, env, encoding: "utf8" });
                    if (child.error?.code === "ENOENT") throw missing;
                    if (child.error) throw child.error;
                    return { status: child.status, stdout: child.stdout, stderr: child.stderr };
                },
                readTextFile: p => fs.promises.readFile(p, "utf8"),
            },
        };
        assert.equal(await recognize("", "auto", opts), "recognized");
        assert.deepEqual(commands, ["uv", "/usr/bin/printenv", uv]);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
