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

插件的实际调用链是：Pot 加载 `main.js`，再通过 `uv run --group <依赖组> <插件目录>/main.py ...` 执行识别。依赖组由所选引擎和后端决定。这个报错可能是 Pot 进程找不到 `uv` 可执行文件，也可能是插件工作目录不存在，并不一定是 Python 路径或模型依赖的问题。

如果 Pot 的 PATH 中找不到 uv，插件在 macOS/Linux 上会尝试当前用户的 `~/.local/bin/uv`；macOS 也会尝试 Homebrew 的默认安装路径。其他位置可在插件配置的 **UV Path (optional)** 中填写 uv 可执行文件的绝对路径（Windows 选 `uv.exe`，不加引号），留空则自动查找。

如果仍然报错，按下面的顺序排查：

1. 新开一个终端，执行 `uv --version`；Windows 用 `where.exe uv`，macOS/Linux 用 `command -v uv`，确认终端能找到 uv。终端和 Pot 的启动环境可能使用不同的 PATH。
2. 安装 uv 或调整 PATH 后，完全退出 Pot 再重新打开并尝试识别。如果仍报错，可将第 1 步得到的绝对路径填入插件的 UV Path 配置。
3. 检查已安装的插件目录及其中的 `main.py` 是否仍然存在。如果还无法定位，请提供操作系统、Pot 版本、uv 的安装方式及 Pot 的启动方式。

首次成功启动 uv 后，准备 Python 环境和下载模型可能较慢（参见上文注意事项）；这与启动时的 `os error 2` 是不同的问题。

## 鸣谢

1. https://github.com/pot-app/pot-desktop

2. https://github.com/RapidAI/RapidOCR

3. https://docs.astral.sh/uv
