"""Sample Geobasis NRW DGM using 20 m cells across Wuppertal."""
from pathlib import Path
from terrain import SERVICE
from urllib.request import urlopen
from PIL import Image
from io import BytesIO
import time
def read(x,y):
    path=Path(f"local/city-{x}-{y}.tif")
    if not path.exists():
        url=SERVICE+("?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=nw_dgm&FORMAT=image/tiff&geotiff:compression=none"
             f"&SUBSET=x({x},{x+4000})&SUBSET=y({y},{y+4000})&SCALESIZE=x(200),y(200)")
        for i in range(3):
            try:
                raw=urlopen(url,timeout=60).read()
                img=Image.open(BytesIO(raw))
                assert img.size==(200,200) and img.tag_v2[33550][:2]==(20.,20.)
                assert img.tag_v2[33922][3:5]==(x,y+4000)
                path.write_bytes(raw)
                break
            except Exception:
                if i==2:raise
                time.sleep(3)
    with Image.open(path) as im:
        im.load()
        low,high=im.getextrema()
        if not (-100 < low <= high < 600): raise ValueError((path,low,high))
        return im.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
if __name__=='__main__':
    grid=Image.new('F',(1200,1000))
    for j in range(5):
        for i in range(6):
            print(i,j,flush=True)
            grid.paste(read(360000+i*4000,5668000+j*4000),(200*i,200*j))
    grid.save('local/dem.tif')

