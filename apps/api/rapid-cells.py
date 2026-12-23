import json,sys,cv2,numpy as np
from pathlib import Path
from rapidocr_onnxruntime import RapidOCR
engine=RapidOCR(intra_op_num_threads=2, inter_op_num_threads=2)
im=cv2.imdecode(np.frombuffer(Path(sys.argv[1]).read_bytes(),dtype=np.uint8),cv2.IMREAD_COLOR)
if im is None: raise ValueError('invalid_image')
scale=min(2,1800/im.shape[1])
if scale!=1: im=cv2.resize(im,None,fx=scale,fy=scale)
results,_=engine(im)
print(json.dumps([{'text':text,'score':float(score),'x':sum(p[0] for p in box)/4,'y':sum(p[1] for p in box)/4,'h':max(p[1] for p in box)-min(p[1] for p in box)} for box,text,score in (results or [])],ensure_ascii=True))
