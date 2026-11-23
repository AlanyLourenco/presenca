"""Gera documentacao/artigo-presenca.pdf a partir de artigo/artigo.html com o Chrome (sem cabeçalho do navegador)."""
import subprocess
from pathlib import Path

aqui = Path(__file__).resolve().parent
html = aqui / "artigo.html"
pdf = aqui.parent / "artigo-presenca.pdf"
chrome = next(p for p in [
    Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
    Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
] if p.exists())
subprocess.run([str(chrome), "--headless=new", "--disable-gpu", "--no-pdf-header-footer",
                f"--print-to-pdf={pdf}", html.as_uri()], check=True, capture_output=True)
print(pdf)
