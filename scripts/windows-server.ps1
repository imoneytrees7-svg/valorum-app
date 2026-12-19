$root = Join-Path (Get-Location) 'dist'
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback,47831)
try { $listener.Start() } catch { Write-Host 'Porta 47831 ocupada. Verifique se o aplicativo ja esta aberto.'; exit 1 }
Write-Host '3 Degraus em http://127.0.0.1:47831 - mantenha esta janela aberta. Ctrl+C encerra.'
Start-Process 'http://127.0.0.1:47831'
$mime = @{'.html'='text/html; charset=utf-8';'.js'='text/javascript; charset=utf-8';'.css'='text/css; charset=utf-8';'.json'='application/json';'.webmanifest'='application/manifest+json';'.png'='image/png';'.svg'='image/svg+xml'}
try { while($true) {
 $client=$listener.AcceptTcpClient(); $client.ReceiveTimeout=5000; $stream=$client.GetStream()
 try {
  $reader=[IO.StreamReader]::new($stream); $line=$reader.ReadLine()
  if(!$line){continue}
  $parts=$line.Split(' '); $method=$parts[0]; $requestPath=[Uri]::UnescapeDataString(($parts[1].Split('?')[0]))
  do { $header=$reader.ReadLine() } while($header)
  if($requestPath -eq '/'){$requestPath='/index.html'}
  $file=[IO.Path]::GetFullPath((Join-Path $root $requestPath.TrimStart('/')))
  $safe=$file.StartsWith(([IO.Path]::GetFullPath($root)+[IO.Path]::DirectorySeparatorChar),[StringComparison]::OrdinalIgnoreCase)
  $status='200 OK'; $type=$mime[[IO.Path]::GetExtension($file)]; if(!$type){$type='application/octet-stream'}
  if($method -ne 'GET' -and $method -ne 'HEAD'){$status='405 Method Not Allowed';$bytes=[Text.Encoding]::UTF8.GetBytes('Method not allowed')}
  elseif(!$safe -or !(Test-Path -LiteralPath $file -PathType Leaf)){$status='404 Not Found';$bytes=[Text.Encoding]::UTF8.GetBytes('Not found')}
  else {$bytes=[IO.File]::ReadAllBytes($file)}
  $response='HTTP/1.1 '+$status+"`r`nContent-Type: "+$type+"`r`nContent-Length: "+$bytes.Length+"`r`nCache-Control: no-cache`r`nX-Content-Type-Options: nosniff`r`nConnection: close`r`n`r`n"
  $headers=[Text.Encoding]::ASCII.GetBytes($response);$stream.Write($headers,0,$headers.Length)
  if($method -ne 'HEAD'){$stream.Write($bytes,0,$bytes.Length)}
 } catch { Write-Host 'Requisicao encerrada.' } finally { $client.Close() }
} } finally { $listener.Stop() }
