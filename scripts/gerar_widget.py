#!/usr/bin/env python3
# Gera public/widget/chat.js a partir da fonte legível widget/chat.fonte.js.
# O arquivo publicado sai só com ASCII (acentos e emojis viram \uXXXX): assim o widget
# funciona em qualquer site, seja qual for a codificação da página da loja.
import os
raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fonte = open(os.path.join(raiz, "widget", "chat.fonte.js"), encoding="utf-8").read()

def esc(c: str) -> str:
    b = c.encode("utf-16-be")
    return "".join("\\u%02x%02x" % (b[i], b[i + 1]) for i in range(0, len(b), 2))

saida = "/* GERADO por scripts/gerar_widget.py a partir de widget/chat.fonte.js (edite a fonte, nao este arquivo). */\n"
saida += "".join(c if ord(c) < 128 else esc(c) for c in fonte)
open(os.path.join(raiz, "public", "widget", "chat.js"), "w", encoding="ascii").write(saida)
print("public/widget/chat.js gerado")
