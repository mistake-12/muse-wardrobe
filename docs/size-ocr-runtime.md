# 本地图片尺码识别

Node API 先使用 Tesseract，无法恢复表格时调用 RapidOCR 中文文字检测，按坐标重建列，并用 Tesseract 识别的尺码标签和数字交叉核对。结果不一致的字段通过 reviewFields 返回，所选行需用户确认后保存。

需要 Python 3 和以下依赖。

```powershell
python -m pip install -r apps/api/requirements-size-ocr.txt
```

可用 SIZE_OCR_PYTHON 指定 Python 可执行文件路径，默认 python。全程本地识别，无需新增云端模型密钥。来源图片只允许现有商品 CDN，子进程设置超时及输出上限，临时图片在识别后删除。

无法确定尺码标签、表头或单元格所属列时不自动猜测。平铺围度与整圈围度、单肩长与总肩宽仍由商家标注或用户确认。
