# Pot-App RapidOCR 文字识别插件 Python 版

## 为什么要弄这个插件

因为官方 [pot-app-recognize-plugin-rapid](https://github.com/pot-app/pot-app-recognize-plugin-rapid) 插件依赖的 [RapidOcrOnnx](https://github.com/RapidAI/RapidOcrOnnx) 更新太慢，我又需要使用他家更新更强的模型，刚好会点 Python，所以就照猫画虎写了这个插件。

本插件支持 RapidOCR 的六种推理引擎：ONNXRuntime（默认）/OpenVINO/PaddlePaddle/PyTorch/TensorRT/MNN，可以自行配置使用。

同时支持常见推理后端切换：

1. ONNXRuntime：CPU / CUDA / DirectML / CoreML / CANN
2. PaddlePaddle：CPU / CUDA / NPU
3. PyTorch：CPU / CUDA / NPU / MPS

> 注意：不同推理引擎与后端的可用性取决于操作系统、硬件和 Python 依赖。例如 `DirectML` 仅支持 Windows，`CoreML` 仅支持 macOS，`TensorRT` 需要 NVIDIA CUDA 环境。

更多模型详情见：https://rapidai.github.io/RapidOCRDocs/main/model_list/

## 使用方法

1. 安装 Python 包管理工具`uv`，确保配好 Python 环境：https://docs.astral.sh/uv/getting-started/installation

2. [下载插件](https://github.com/ferstar/pot-app-recognize-plugin-rapid-py/releases)，解压出`plugin.com.pot-app.rapid-py.potext`文件

3. 打开 Pot-偏好设置-服务设置-翻译-添加外部插件-安装外部插件-选中`plugin.com.pot-app.rapid-py.potext`文件即可

4. Pot-偏好设置-服务设置-添加外部插件-选择`Rapid OCR Python Version`-配置需要的模型-保存即可使用

> 注意：首次使用因后台需要配置 Python 环境及下载模型，可能会比较慢，请确保网络连接顺畅并耐心等待，初始化完成后即可完全离线使用。

> 如果你把所有模型都尝试一遍的话，请注意你的硬盘空间，大概会吃掉 6~7G。如无必要，不建议尝试`PyTorch`模型。

## 常见问题排查

### 报错 `No such file or directory (os error 2)`

插件的实际调用链是：Pot 加载 `main.js`，`main.js` 再执行 `uv run --group <引擎> <插件目录>/main.py`（见 `main.js` 中的 `run('uv', ...)`）。出现这个报错时，通常是 Pot 运行时找不到 `uv` 命令本身，而不是模型或 Python 依赖出了问题。

按下面的顺序检查一般可以定位：

1. 新开一个终端，确认 `uv --version` 有正常输出；Windows 可用 `where uv`，macOS/Linux 可用 `which uv`，确认 uv 所在目录确实在 PATH 中。
2. 如果 Pot 是在安装 uv 之前启动的，请完全退出 Pot 再重新打开：进程只在启动那一刻读取一次 PATH，装好 uv 之后对已在运行的 Pot 不会自动生效。
3. 以上都没问题的话，首次识别比较慢是正常现象——uv 需要先按 `pyproject.toml` 与 `uv.lock` 准备好运行环境，然后才会下载模型（参见上文注意事项）。

## 鸣谢

1. https://github.com/pot-app/pot-desktop

2. https://github.com/RapidAI/RapidOCR

3. https://docs.astral.sh/uv
