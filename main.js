const RESULT_START = "__POT_APP_OCR_RESULT_START__";
const RESULT_END = "__POT_APP_OCR_RESULT_END__";

function resolveUvGroup(engine, backend) {
    if (engine === "onnxruntime" && backend === "cuda") {
        return "onnxruntime-gpu";
    }
    if (engine === "onnxruntime" && backend === "directml") {
        return "onnxruntime-directml";
    }
    return engine;
}

function errorText(error) {
    return String(error?.message ?? error);
}

function isNotFound(error) {
    // Pot's Rust run_binary serializes spawn errors as strings.
    return /\(os error 2\)$/.test(errorText(error));
}

function isAbsolutePath(path, osType) {
    if (osType === "Windows_NT") {
        return /^[a-z]:[\\/]/i.test(path) || /^\\\\[^\\]+\\[^\\]+\\/.test(path);
    }
    return path.startsWith("/");
}

async function runUv(args, config, utils) {
    const { run, osType, pluginDir, readTextFile } = utils;
    const configured = (config.uv_path ?? "").trim();
    if (configured && !isAbsolutePath(configured, osType)) {
        throw new Error("UV Path must be an absolute executable path, without quotes.");
    }

    try {
        return await run(configured || "uv", args);
    } catch (error) {
        if (!isNotFound(error)) throw error;

        // ENOENT from run_binary also covers a missing plugin working directory.
        // The bundled entry must be readable before trying another executable.
        try {
            await readTextFile(`${pluginDir}/main.py`);
        } catch (entryError) {
            throw new Error(`Cannot launch uv (${errorText(error)}). Cannot read the plugin's main.py (${errorText(entryError)}); check or reinstall the plugin.`);
        }

        if (!configured && (osType === "Darwin" || osType === "Linux")) {
            // Launch Services / desktop launchers may omit the uv install dir
            // from PATH. Use the host's actual HOME, with no shell or scan.
            let homeDir = "";
            try {
                const home = await run("/usr/bin/printenv", ["HOME"]);
                if (home.status === 0) homeDir = home.stdout.replace(/\r?\n$/, "");
            } catch (homeError) {
                // Do not hide a permission failure while resolving the executable.
                if (!isNotFound(homeError)) throw homeError;
            }
            const candidates = [];
            if (homeDir.startsWith("/")) {
                candidates.push(`${homeDir.replace(/\/$/, "")}/.local/bin/uv`);
            }
            if (osType === "Darwin") {
                candidates.push("/opt/homebrew/bin/uv", "/usr/local/bin/uv");
            }

            for (const candidate of candidates) {
                try {
                    return await run(candidate, args);
                } catch (candidateError) {
                    if (!isNotFound(candidateError)) throw candidateError;
                }
            }
        }

        throw new Error(`Cannot launch uv from Pot (${errorText(error)}). Check the executable and plugin directory, or set UV Path to the full path to uv (uv.exe on Windows).`);
    }
}

async function recognize(_base64, lang, options) {
    const { config, utils } = options;
    const { cacheDir, pluginDir } = utils;
    const { engine = "onnxruntime", backend = "auto", ocr = "PP-OCRv5" } = config;
    const uvGroup = resolveUvGroup(engine, backend);
    const result = await runUv([
        `run`,
        `--group`,
        `${uvGroup}`,
        `${pluginDir}/main.py`,
        `${engine}`,
        `${ocr}`,
        `${backend}`,
        `${cacheDir}/pot_screenshot_cut.png`,
    ], config, utils);
    if (result.status === 0) {
        const stdout = result.stdout ?? "";
        const start = stdout.indexOf(RESULT_START);
        const end = stdout.indexOf(RESULT_END);

        if (start !== -1 && end !== -1 && end > start) {
            return stdout
                .slice(start + RESULT_START.length, end)
                .trim();
        }

        return stdout.trim();
    } else {
        throw Error(result.stderr);
    }
}
