from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import webbrowser
ROOT=Path(__file__).resolve().parent.parent/'dist'
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs): super().__init__(*args,directory=str(ROOT),**kwargs)
    def end_headers(self):
        self.send_header('Cache-Control','no-cache')
        self.send_header('X-Content-Type-Options','nosniff')
        super().end_headers()
address=('127.0.0.1',47831)
server=ThreadingHTTPServer(address,Handler)
print('3 Degraus aberto em http://127.0.0.1:47831 — mantenha esta janela aberta.')
webbrowser.open('http://127.0.0.1:47831')
try: server.serve_forever()
except KeyboardInterrupt: server.server_close()
