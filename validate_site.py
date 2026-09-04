from pathlib import Path
from html.parser import HTMLParser
import json,re,sys
root=Path(__file__).parent
errors=[]
class P(HTMLParser):
 def __init__(self):super().__init__();self.title='';self.desc='';self.canon='';self.og='';self.in_title=False;self.images=[];self.scripts=[]
 def handle_starttag(self,tag,attrs):
  a=dict(attrs)
  if tag=='title':self.in_title=True
  if tag=='meta' and a.get('name')=='description':self.desc=a.get('content','')
  if tag=='link' and a.get('rel')=='canonical':self.canon=a.get('href','')
  if tag=='meta' and a.get('property')=='og:image':self.og=a.get('content','')
  if tag=='img':self.images.append(a)
 def handle_endtag(self,tag):
  if tag=='title':self.in_title=False
 def handle_data(self,data):
  if self.in_title:self.title+=data
for f in root.rglob('*.html'):
 p=P();p.feed(f.read_text(encoding='utf-8'))
 if not p.title:errors.append(f'{f}: missing title')
 if not p.desc:errors.append(f'{f}: missing description')
 if not p.canon.startswith('https://3xb.me/'):errors.append(f'{f}: bad canonical {p.canon}')
 if p.og!='https://3xb.me/assets/social/og-tutela-1200x630.png':errors.append(f'{f}: bad OG image')
 for img in p.images:
  if 'alt' not in img:errors.append(f'{f}: image without alt {img.get("src")}')
for req in ['CNAME','.nojekyll','robots.txt','sitemap.xml','llms.txt','site.webmanifest','favicon.ico','favicon.svg','apple-touch-icon.png','assets/social/og-tutela-1200x630.png']:
 if not (root/req).exists():errors.append('missing '+req)
if (root/'CNAME').read_text().strip()!='3xb.me':errors.append('CNAME mismatch')
if errors:
 print('\n'.join(errors));sys.exit(1)
print('OK: '+str(len(list(root.rglob('*.html'))))+' HTML files validated; required deployment/SEO assets present.')
