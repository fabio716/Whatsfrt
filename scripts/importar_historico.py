#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Importa o HISTÓRICO do WhatsApp Business do celular (backup .crypt15 com chave
# de 64 dígitos) para o WhatsFRT: cada conversa vai para o cliente certo, com
# data, hora, fotos, vídeos, áudios e documentos.
#
#   python3 scripts/importar_historico.py "/opt/historico/WhatsApp Business" --simular
#   python3 scripts/importar_historico.py "/opt/historico/WhatsApp Business"
#
# Regras:
#   • A chave é digitada escondida (nunca vai para log, arquivo ou argumento).
#   • Grupos, listas de transmissão, status e mensagens de sistema ficam de fora.
#   • Cliente que já está no WhatsFRT recebe só as mensagens ANTERIORES à primeira
#     que o sistema já tem — nada duplica. Rodar de novo não duplica nada
#     (cada mensagem guarda o id do WhatsApp, que é único).
#   • Cliente que só existe no celular é criado com o telefone como nome.
#   • --simular mostra o que seria importado sem gravar nada.
#
# Precisa de: python3-cryptography (apt install -y python3-cryptography).
# ═══════════════════════════════════════════════════════════════════════════
import argparse, csv, datetime, getpass, hashlib, hmac, io, mimetypes, os, re, secrets
import shutil, sqlite3, subprocess, sys, tempfile, zlib

CONTAINER_APP = "whatsfrt_app"
CONTAINER_DB = "whatsfrt_postgres"
DIR_MIDIA_APP = "/app/private-uploads"
LOTE = 500


def sair(msg: str) -> None:
    print(f"\n❌ {msg}")
    sys.exit(1)


# ─── 1. Abrir o backup ──────────────────────────────────────────────────────

def chave_crypt15(hex64: str) -> list[bytes]:
    raiz = bytes.fromhex(hex64)
    # Derivação do WhatsApp para .crypt15: HMAC(zeros, raiz) → HMAC(·, "backup encryption"+0x01).
    semente = hmac.new(b"\x00" * 32, raiz, hashlib.sha256).digest()
    derivada = hmac.new(semente, b"backup encryption\x01", hashlib.sha256).digest()
    return [derivada, raiz]


def campos_16_bytes(buf: bytes, prof: int = 0) -> list[bytes]:
    """Procura no cabeçalho (protobuf) os campos de 16 bytes — um deles é o IV."""
    achados, i = [], 0
    while i < len(buf) and prof < 4:
        try:
            tag, i = ler_varint(buf, i)
            tipo = tag & 7
            if tipo == 0:
                _, i = ler_varint(buf, i)
            elif tipo == 2:
                n, i = ler_varint(buf, i)
                pedaco = buf[i:i + n]
                i += n
                if n == 16:
                    achados.append(pedaco)
                achados += campos_16_bytes(pedaco, prof + 1)
            elif tipo == 1:
                i += 8
            elif tipo == 5:
                i += 4
            else:
                break
        except IndexError:
            break
    return achados


def ler_varint(buf: bytes, i: int) -> tuple[int, int]:
    v, desloc = 0, 0
    while True:
        b = buf[i]
        i += 1
        v |= (b & 0x7F) << desloc
        if not b & 0x80:
            return v, i
        desloc += 7


def decifrar(arquivo: str, hex64: str, saida: str) -> None:
    from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

    with open(arquivo, "rb") as f:
        tam = f.read(1)[0]
        flag = f.read(1)
        if flag != b"\x01":
            f.seek(1)
        cab = f.read(tam)
        inicio = f.tell()
        total = os.path.getsize(arquivo)
        amostra = f.read(4096)

    escolha = None
    for chave in chave_crypt15(hex64):
        for iv in campos_16_bytes(cab):
            d = Cipher(algorithms.AES(chave), modes.GCM(iv)).decryptor().update(amostra)
            try:
                if zlib.decompressobj().decompress(d)[:16] == b"SQLite format 3\x00":
                    escolha = (chave, iv)
                    break
            except zlib.error:
                pass
        if escolha:
            break
    if not escolha:
        sair("Não consegui abrir o backup. Confira a chave de 64 dígitos (e se o backup foi feito DEPOIS de ativar a chave).")

    # Decifra tudo menos os 16 bytes finais (verificação). O zlib para sozinho no
    # fim do banco e confere a integridade — sobra de 16 bytes do formato fica de fora.
    dec = Cipher(algorithms.AES(escolha[0]), modes.GCM(escolha[1])).decryptor()
    z = zlib.decompressobj()
    with open(arquivo, "rb") as f, open(saida, "wb") as out:
        f.seek(inicio)
        resta = total - inicio - 16
        while resta > 0 and not z.eof:
            bloco = f.read(min(8 << 20, resta))
            resta -= len(bloco)
            out.write(z.decompress(dec.update(bloco)))
        out.write(z.flush())
    if not z.eof:
        sair("O backup parece incompleto (arquivo cortado na cópia?). Copie de novo o msgstore.db.crypt15.")


# ─── 2. Banco do WhatsFRT ───────────────────────────────────────────────────

def psql(sql: str | None = None, arquivo: str | None = None, csv_saida: bool = False) -> str:
    base = os.environ.get("HIST_PSQL")  # testes: psql local
    cmd = base.split() if base else ["docker", "exec", "-i", CONTAINER_DB, "sh", "-c",
                                      'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -q']
    entrada = open(arquivo, "rb").read() if arquivo else (sql or "").encode()
    if csv_saida:
        entrada = f"\\copy ({sql}) TO STDOUT WITH CSV".encode()
    r = subprocess.run(cmd, input=entrada, capture_output=True)
    if r.returncode != 0:
        sair("Erro no banco: " + r.stderr.decode(errors="replace")[-800:])
    return r.stdout.decode()


def chave_tel(digitos: str) -> str:
    """Mesmo cliente com ou sem o 9º dígito → mesma chave."""
    if digitos.startswith("55") and len(digitos) == 13 and digitos[4] == "9":
        return digitos[:4] + digitos[5:]
    return digitos


def telefone_legivel(d: str) -> str:
    if d.startswith("55") and len(d) in (12, 13):
        n = d[4:]
        return f"+55 {d[2:4]} {n[:-4]}-{n[-4:]}"
    return f"+{d}"


# ─── 3. Leitura das conversas ───────────────────────────────────────────────

ROTULO = {
    1: "📷 Foto", 2: "🎤 Áudio", 3: "🎬 Vídeo", 9: "📄 Documento", 13: "🎬 GIF", 20: "Figurinha",
}
SEM_ARQUIVO = {4: "👤 Contato compartilhado", 5: "📍 Localização", 16: "📍 Localização em tempo real",
               15: "🚫 Mensagem apagada", 42: "👁️ Foto de visualização única", 43: "👁️ Vídeo de visualização única"}
NOME_SEGURO = re.compile(r"[^a-zA-Z0-9._-]")


def localizar_arquivo(pasta: str, caminho: str | None) -> str | None:
    if not caminho:
        return None
    c = caminho.replace("\\", "/")
    tentativas = [c]
    if "Media/" in c:
        tentativas.append(c[c.index("Media/"):])
    for t in tentativas:
        p = os.path.join(pasta, t.lstrip("/"))
        if os.path.isfile(p):
            return p
    return None


def ler_mensagens(db: str, pasta: str):
    con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
    tabelas = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    if not {"message", "chat", "jid"} <= tabelas:
        sair("Formato de backup não reconhecido (WhatsApp muito antigo?). Atualize o app e faça o backup de novo.")
    tem_midia = "message_media" in tabelas
    lid = {}
    if "jid_map" in tabelas:  # contas novas usam "@lid" no lugar do telefone
        for l, j in con.execute("SELECT lid_row_id, jid_row_id FROM jid_map"):
            lid[l] = j
    jids = {r[0]: (r[1] or "", r[2] or "") for r in con.execute("SELECT _id, user, server FROM jid")}

    def telefone(jid_row):
        user, server = jids.get(jid_row, ("", ""))
        if server == "lid" and jid_row in lid:
            user, server = jids.get(lid[jid_row], ("", ""))
        if server != "s.whatsapp.net" or not user.isdigit():
            return None  # grupo, transmissão, status, @lid sem telefone
        return user

    sql = ("SELECT m.chat_row_id, c.jid_row_id, m.from_me, m.key_id, m.timestamp, m.message_type, m.text_data"
           + (", mm.file_path, mm.mime_type, mm.media_name" if tem_midia else ", NULL, NULL, NULL")
           + " FROM message m JOIN chat c ON c._id = m.chat_row_id"
           + (" LEFT JOIN message_media mm ON mm.message_row_id = m._id" if tem_midia else "")
           + " WHERE m.key_id IS NOT NULL AND m.timestamp > 0 ORDER BY m.timestamp")
    for chat, jid_row, from_me, key_id, ts, tipo, texto, arq, mime, nome in con.execute(sql):
        tel = telefone(jid_row)
        if not tel:
            continue
        yield tel, bool(from_me), str(key_id), int(ts), int(tipo or 0), texto, arq, mime, nome


# ─── 4. Importação ──────────────────────────────────────────────────────────

def q(v) -> str:
    if v is None:
        return "NULL"
    return "'" + str(v).replace("\x00", "").replace("'", "''") + "'"


def main() -> None:
    ap = argparse.ArgumentParser(description="Importa o histórico do WhatsApp do celular para o WhatsFRT.")
    ap.add_argument("pasta", help='pasta "WhatsApp Business" copiada do celular')
    ap.add_argument("--simular", action="store_true", help="mostra o resumo sem gravar nada")
    ap.add_argument("--db", help="msgstore.db já aberto (pula a chave)")
    a = ap.parse_args()

    pasta = os.path.abspath(a.pasta)
    if not os.path.isdir(pasta):
        sair(f"Pasta não encontrada: {pasta}")

    trab = tempfile.mkdtemp(prefix="historico-", dir=os.environ.get("HIST_TMP", "/root" if os.geteuid() == 0 else None))
    os.chmod(trab, 0o700)
    try:
        if a.db:
            db = a.db
        else:
            try:
                import cryptography  # noqa: F401
            except ImportError:
                sair("Falta um pacote. Rode:  apt install -y python3-cryptography  e tente de novo.")
            dbs = os.path.join(pasta, "Databases")
            cands = sorted((os.path.join(dbs, n) for n in os.listdir(dbs) if n.startswith("msgstore") and n.endswith(".crypt15")),
                           key=lambda p: (os.path.basename(p) != "msgstore.db.crypt15", -os.path.getmtime(p))) if os.path.isdir(dbs) else []
            if not cands:
                sair(f"Não achei {dbs}/msgstore.db.crypt15. Copie a pasta inteira do WhatsApp Business.")
            print(f"Backup: {cands[0]}")
            hex64 = re.sub(r"\s", "", getpass.getpass("Chave de 64 dígitos (não aparece ao digitar): ")).lower()
            if not re.fullmatch(r"[0-9a-f]{64}", hex64):
                sair("A chave precisa ter 64 caracteres (números 0-9 e letras a-f).")
            db = os.path.join(trab, "msgstore.db")
            print("Abrindo o backup...")
            decifrar(cands[0], hex64, db)
            del hex64

        print("Lendo os clientes do WhatsFRT...")
        existentes = {}
        saida = psql('SELECT c.id, c."whatsappId", (SELECT (extract(epoch FROM min(m."createdAt")) * 1000)::bigint FROM messages m WHERE m."contactId" = c.id) '
                     "FROM contacts c WHERE c.\"whatsappId\" LIKE '%@s.whatsapp.net'", csv_saida=True)
        for cid, wid, menor in csv.reader(io.StringIO(saida)):
            d = wid.split("@")[0]
            corte = int(menor) if menor else None
            existentes[chave_tel(d)] = (wid, corte)

        print("Lendo as conversas do backup...")
        novos, msgs, faltou, bytes_midia = {}, [], 0, 0
        clientes_antigos, ignoradas = set(), 0
        estagio = os.path.join(trab, "midia")
        os.makedirs(estagio)
        for tel, from_me, key_id, ts, tipo, texto, arq, mime, nome in ler_mensagens(db, pasta):
            k = chave_tel(tel)
            if k in existentes:
                wid, corte = existentes[k]
                if corte is not None and ts >= corte:
                    ignoradas += 1  # já está no WhatsFRT
                    continue
                clientes_antigos.add(wid)
            else:
                wid = novos.setdefault(k, f"{tel}@s.whatsapp.net")

            corpo, url, tipo_midia = (texto or "").strip(), None, None
            if tipo in ROTULO:
                origem = localizar_arquivo(pasta, arq)
                if origem:
                    ext = os.path.splitext(origem)[1][:10] or (mimetypes.guess_extension(mime or "") or ".bin")
                    nome_final = NOME_SEGURO.sub("_", f"hist-{key_id}")[:180] + NOME_SEGURO.sub("", ext)
                    destino = os.path.join(estagio, nome_final)
                    if not a.simular and not os.path.exists(destino):
                        try:
                            os.link(origem, destino)
                        except OSError:
                            shutil.copy2(origem, destino)
                    bytes_midia += os.path.getsize(origem)
                    url = f"/api/media/{nome_final}"
                    tipo_midia = mime or mimetypes.guess_type(origem)[0] or "application/octet-stream"
                    if tipo == 9 and nome and not corpo:
                        corpo = f"📄 {nome}"
                else:
                    faltou += 1
                    corpo = corpo or f"{ROTULO[tipo]} do histórico (o arquivo não estava no celular)"
            elif tipo in SEM_ARQUIVO and not corpo:
                corpo = SEM_ARQUIVO[tipo]
            if not corpo and not url:
                continue  # sistema, chamada, tipo sem conteúdo
            quando = datetime.datetime.fromtimestamp(ts / 1000, datetime.timezone.utc).strftime("%Y-%m-%d %H:%M:%S.%f")[:-3]
            msgs.append((wid, corpo, "OUTBOUND" if from_me else "INBOUND", quando, key_id, url, tipo_midia))

        # Contatos novos sem nenhuma mensagem aproveitável não são criados.
        usados = {m[0] for m in msgs}
        novos = {k: w for k, w in novos.items() if w in usados}
        print("\n══════════ RESUMO ══════════")
        print(f"  Mensagens a importar ........ {len(msgs):,}".replace(",", "."))
        print(f"  Clientes que já existiam .... {len(clientes_antigos):,}".replace(",", "."))
        print(f"  Clientes novos .............. {len(novos):,}".replace(",", "."))
        print(f"  Mídias encontradas .......... {bytes_midia / 1e9:.2f} GB")
        print(f"  Mídias que faltaram ......... {faltou:,}".replace(",", "."))
        print(f"  Já estavam no WhatsFRT ...... {ignoradas:,} (puladas)".replace(",", "."))
        if a.simular:
            print("\nSimulação: nada foi gravado. Rode sem --simular para importar.")
            return
        if not msgs:
            print("\nNada a importar.")
            return

        # Mídias primeiro: assim nenhuma mensagem aponta para arquivo inexistente.
        if os.listdir(estagio):
            print("\nCopiando as mídias para o WhatsFRT...")
            destino_teste = os.environ.get("HIST_MIDIA_DIR")
            if destino_teste:
                for n in os.listdir(estagio):
                    shutil.copy2(os.path.join(estagio, n), destino_teste)
            else:
                for cmd in (["docker", "cp", estagio + "/.", f"{CONTAINER_APP}:{DIR_MIDIA_APP}/"],
                            ["docker", "exec", "-u", "0", CONTAINER_APP, "sh", "-c",
                             f"find {DIR_MIDIA_APP} -maxdepth 1 -name 'hist-*' ! -user 1001 -exec chown 1001:1001 {{}} +"]):
                    r = subprocess.run(cmd, capture_output=True)
                    if r.returncode != 0:
                        sair("Falha ao copiar mídias: " + r.stderr.decode(errors="replace")[-500:])

        print("Gravando no banco...")
        sql = os.path.join(trab, "importar.sql")
        with open(sql, "w", encoding="utf-8") as f:
            f.write("BEGIN;\n")
            for k, wid in novos.items():
                f.write('INSERT INTO contacts (id, "whatsappId", name, "createdAt", "updatedAt") VALUES '
                        f"({q('h' + secrets.token_hex(12))}, {q(wid)}, {q(telefone_legivel(wid.split('@')[0]))}, now(), now()) "
                        'ON CONFLICT ("whatsappId") DO NOTHING;\n')
            for i in range(0, len(msgs), LOTE):
                linhas = ",\n".join(
                    f"({q('h' + secrets.token_hex(12))}, {q(w)}, {q(c)}, {q(d)}, {q(t)}, {q(kid)}, {q(u)}, {q(mt)})"
                    for w, c, d, t, kid, u, mt in msgs[i:i + LOTE])
                f.write('INSERT INTO messages (id, "contactId", body, direction, status, "createdAt", "updatedAt", '
                        '"whatsappKeyId", "mediaUrl", "mediaType")\n'
                        'SELECT v.id, c.id, v.body, v.dir::"MessageDirection", \'DELIVERED\'::"MessageStatus", '
                        "v.ts::timestamp, now(), v.kid, v.url, v.mt FROM (VALUES\n" + linhas +
                        ') AS v(id, wid, body, dir, ts, kid, url, mt) JOIN contacts c ON c."whatsappId" = v.wid '
                        'ON CONFLICT ("whatsappKeyId") DO NOTHING;\n')
            f.write("COMMIT;\n")
        psql(arquivo=sql)
        print(f"\n✅ Histórico importado: {len(msgs):,} mensagens.".replace(",", "."))
        print("   Pode apagar a pasta copiada do celular quando quiser (as mídias já estão no WhatsFRT).")
    finally:
        shutil.rmtree(trab, ignore_errors=True)  # apaga o banco aberto e os arquivos temporários


if __name__ == "__main__":
    main()
