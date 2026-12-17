import io,json,requests,time,logging,olefile,re,zlib,struct,zipfile,threading
from pathlib import Path
from pypdf import PdfReader
from concurrent.futures import ThreadPoolExecutor
logging.disable(logging.WARNING)
def extract(b):
 if b.startswith(b'%PDF'):
  reader=PdfReader(io.BytesIO(b))
  return '\n'.join(reader.pages[i].extract_text() for i in range(min(len(reader.pages),30)))
 if b.startswith(b'PK'):
  z=zipfile.ZipFile(io.BytesIO(b))
  return ' '.join(re.sub('<[^>]*>',' ',z.read(i).decode()) for i in z.infolist() if i.filename.startswith('Contents/section') and i.file_size<5000000)
 text=[]
 with olefile.OleFileIO(io.BytesIO(b)) as o:
  compressed=o.openstream('FileHeader').read()[36]&1
  for name in o.listdir():
   if name[0]!='BodyText':continue
   raw=o.openstream(name).read()
   if compressed:raw=zlib.decompressobj(-15).decompress(raw,8000000)
   i=0
   while i+4<=len(raw):
    header=struct.unpack_from('<I',raw,i)[0];i+=4
    size=header>>20
    if size==4095:size=struct.unpack_from('<I',raw,i)[0];i+=4
    if header&1023==67:text.append(raw[i:i+size].decode('utf-16le','ignore'))
    i+=size
 return ' '.join(text)
