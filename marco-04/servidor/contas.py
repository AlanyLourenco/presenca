"""
Projeto Presenca - contas de PROFESSOR (entrega final).

Cada professor cria a conta no painel web (nome, e-mail, senha) e usa a mesma
conta no painel e na area do professor do aplicativo. A credencial antiga de
segredos.json (usuario "professor") continua valendo como ADMINISTRADOR: ve
todas as turmas.

Senha:
  - guardada so como resumo scrypt(senha, sal) com sal aleatorio de 16 bytes
    (o servidor nunca guarda a senha);
  - no aplicativo, a senha NUNCA passa pelo broker. Login por desafio:
        app  -> pedido  {email}
        srv  -> desafio {sal, nonce}           (sal falso e estavel se o e-mail nao existe:
                                                quem pergunta nao descobre quem tem conta)
        app  -> prova   HMAC-SHA256(scrypt(senha, sal), nonce)
        srv  -> resultado {ok, nome}
    Quem escuta o broker ve so o sal, o nonce (de uso unico) e a prova.
    Limite conhecido: com a prova e o nonce, alguem pode tentar adivinhar uma
    senha FRACA fora do ar (por isso a senha tem no minimo 8 caracteres e o
    scrypt e caro de proposito).
"""

import hashlib
import hmac
import re
import secrets
import threading
import time

SCRYPT = {"n": 2 ** 14, "r": 8, "p": 1, "dklen": 32}     # o app usa os MESMOS parametros
SENHA_MINIMA = 8
EMAIL = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$")
ADMIN = "professor"                    # usuario da credencial de segredos.json
DESAFIO_S = 60
ERROS_ANTES_DE_ESPERAR = 5


def resumo(senha, sal_hex):
    """scrypt(senha, sal) em hex. O app (lib/conta.ts) calcula exatamente o mesmo."""
    return hashlib.scrypt(senha.encode("utf-8"), salt=bytes.fromhex(sal_hex), maxmem=64 * 1024 * 1024,
                          **SCRYPT).hex()


def prova(resumo_hex, nonce):
    """O que o app manda no lugar da senha: HMAC-SHA256(resumo, nonce), em hex."""
    return hmac.new(bytes.fromhex(resumo_hex), nonce.encode("utf-8"), hashlib.sha256).hexdigest()


def normalizar_email(email):
    return str(email or "").strip().lower()


class Contas:
    """Contas de professor sobre o banco (Banco ou BancoMemoria: mesma interface).

    Uma conta e um dict: {email, nome, admin}. O administrador (segredos.json)
    vive so em memoria e ve todas as turmas."""

    def __init__(self, banco, credencial_admin=None, segredo=None):
        self.banco = banco
        self.segredo = segredo or secrets.token_bytes(32)      # deriva os sais falsos
        cred = credencial_admin or {}
        senha = cred.get("senha") or ""
        self.admin = None
        if senha and "COLE-AQUI" not in senha:
            sal = hashlib.sha256(b"presenca-admin|" + self.segredo).hexdigest()[:32]
            self.admin = {"email": cred.get("usuario", ADMIN), "nome": "Administrador",
                          "sal": sal, "hash": resumo(senha, sal), "admin": True}
        self.desafios = {}             # pedidoId -> (email, nonce, aluno, expira)
        self.erros = {}                # email -> (quantos, desde)
        self.trava = threading.Lock()

    # -- consulta ----------------------------------------------------------------
    def _registro(self, email):
        """{email, nome, sal, hash, admin} ou None (nao existe). Levanta se o banco esta fora."""
        email = normalizar_email(email)
        if self.admin and email == self.admin["email"]:
            return self.admin
        r = self.banco.professor(email)
        if r is False:
            raise RuntimeError("banco fora do ar")
        return None if r is None else {**r, "admin": False}

    @staticmethod
    def publica(reg):
        return {"email": reg["email"], "nome": reg["nome"], "admin": bool(reg.get("admin"))}

    def conta(self, email):
        """A conta publica deste e-mail, ou None (nao existe ou banco fora)."""
        try:
            reg = self._registro(email)
        except RuntimeError:
            return None
        return None if reg is None else self.publica(reg)

    def esperando(self, email):
        n, desde = self.erros.get(normalizar_email(email), (0, 0))
        return n >= ERROS_ANTES_DE_ESPERAR and time.time() - desde < 60

    def _errou(self, email):
        email = normalizar_email(email)
        n, desde = self.erros.get(email, (0, time.time()))
        self.erros[email] = (n + 1, desde if n else time.time())

    # -- criar e entrar (painel web) ---------------------------------------------
    def criar(self, nome, email, senha):
        """Devolve (conta, None) ou (None, motivo)."""
        nome, email = str(nome or "").strip(), normalizar_email(email)
        if not 2 <= len(nome) <= 80:
            return None, "Escreva o seu nome (2 a 80 letras)."
        if not EMAIL.match(email) or (self.admin and email == self.admin["email"]):
            return None, "E-mail inválido."
        if len(senha or "") < SENHA_MINIMA:
            return None, f"A senha precisa de pelo menos {SENHA_MINIMA} caracteres."
        sal = secrets.token_hex(16)
        return self._gravar_nova(nome, email, sal, resumo(senha, sal))

    def criar_com_resumo(self, nome, email, sal, resumo_hex):
        """Conta criada pelo APP: a senha nunca chega aqui, so o resumo scrypt
        (aberto por seguranca.abrir_resumo). O tamanho minimo da senha e
        conferido no app, antes de calcular o resumo."""
        nome, email = str(nome or "").strip(), normalizar_email(email)
        if not 2 <= len(nome) <= 80:
            return None, "Escreva o seu nome (2 a 80 letras)."
        if not EMAIL.match(email) or (self.admin and email == self.admin["email"]):
            return None, "E-mail inválido."
        if not re.fullmatch(r"[0-9a-f]{32}", sal or "") or not re.fullmatch(r"[0-9a-f]{64}", resumo_hex or ""):
            return None, "Pedido inválido."
        return self._gravar_nova(nome, email, sal, resumo_hex)

    def _gravar_nova(self, nome, email, sal, hash_):
        criado = self.banco.criar_professor(email, nome, sal, hash_)
        if criado is None:
            return None, "Banco fora do ar. Tente de novo em instantes."
        if not criado:
            return None, "Já existe uma conta com esse e-mail."
        return {"email": email, "nome": nome, "admin": False}, None

    def conferir(self, email, senha):
        """Login com senha (painel web). Devolve a conta ou None."""
        if self.esperando(email):
            return None
        try:
            reg = self._registro(email)
        except RuntimeError:
            return None
        if reg is None or not hmac.compare_digest(resumo(str(senha or ""), reg["sal"]), reg["hash"]):
            self._errou(email)
            return None
        self.erros.pop(normalizar_email(email), None)
        return self.publica(reg)

    def trocar_senha(self, conta, atual, nova):
        if conta.get("admin"):
            return "A senha do administrador fica em segredos.json (rode configurar.py)."
        if self.conferir(conta["email"], atual) is None:
            return "A senha atual não confere."
        if len(nova or "") < SENHA_MINIMA:
            return f"A nova senha precisa de pelo menos {SENHA_MINIMA} caracteres."
        sal = secrets.token_hex(16)
        if not self.banco.trocar_senha_professor(conta["email"], sal, resumo(nova, sal)):
            return "Banco fora do ar. Tente de novo em instantes."
        return None

    # -- login do aplicativo por desafio -------------------------------------------
    def desafio(self, pedido_id, email, aluno):
        """Sal e nonce para o app. Sal FALSO (estavel) se o e-mail nao existe."""
        email = normalizar_email(email)
        try:
            reg = self._registro(email)
        except RuntimeError:
            return None
        sal = reg["sal"] if reg else hmac.new(self.segredo, email.encode(), hashlib.sha256).hexdigest()[:32]
        nonce = secrets.token_hex(16)
        with self.trava:
            agora = time.time()
            for k in [k for k, v in self.desafios.items() if v[3] < agora]:
                del self.desafios[k]
            self.desafios[pedido_id] = (email, nonce, aluno, agora + DESAFIO_S)
        return {"sal": sal, "nonce": nonce, "scrypt": {k: SCRYPT[k] for k in ("n", "r", "p", "dklen")}}

    def conferir_prova(self, pedido_id, aluno, prova_hex):
        """Devolve (conta, None) ou (None, motivo). O desafio so vale uma vez."""
        with self.trava:
            d = self.desafios.pop(pedido_id, None)
        if d is None or d[3] < time.time():
            return None, "pedido vencido; tente de novo"
        email, nonce, aluno_do_pedido, _ = d
        if aluno != aluno_do_pedido:
            return None, "prova de outro aparelho"
        if self.esperando(email):
            return None, "muitas tentativas; espere um minuto"
        try:
            reg = self._registro(email)
        except RuntimeError:
            return None, "banco fora do ar"
        if reg is None or not hmac.compare_digest(prova(reg["hash"], nonce), str(prova_hex)):
            self._errou(email)
            return None, "e-mail ou senha não conferem"
        self.erros.pop(email, None)
        return self.publica(reg), None

    # -- turmas de cada professor ----------------------------------------------------
    def turmas(self, conta):
        """Codigos das turmas da conta; None = administrador (todas)."""
        if conta.get("admin"):
            return None
        return self.banco.turmas_do_professor(conta["email"]) or []

    def pode_ver(self, conta, turma):
        t = self.turmas(conta)
        return t is None or turma in t

    def vincular(self, conta, turma):
        """Poe a turma na conta. A turma tem UM dono: o codigo e publico (os alunos o
        recebem por QR), entao saber o codigo nao basta para ver nomes e mandar
        comandos. Quem cria a turma no app ja vira dono (servidor._processar_turma);
        o administrador ve todas e resolve casos de turma compartilhada."""
        if conta.get("admin"):
            return "O administrador já vê todas as turmas."
        donos = self.banco.professores_da_turma(turma)
        if donos is None:
            return "Banco fora do ar."
        if donos and conta["email"] not in donos:
            return "Esta turma já está na conta de outro professor. Peça ao administrador."
        return None if self.banco.vincular_turma(conta["email"], turma) else "Banco fora do ar."

    def desvincular(self, conta, turma):
        if conta.get("admin"):
            return None
        return None if self.banco.desvincular_turma(conta["email"], turma) else "Banco fora do ar."
