"""Primer filtro de propuestas. Solo una revisión humana permite publicarlas."""

import re
import unicodedata


_NO_ADMITIDO = re.compile(
    r"(?<!com)put[ao]|mierda|weon|huevon|culiao|culiado|conchet|conchat|ctm|"
    r"vagina|porno|sexo|sexual|folar|maricon|imbecil|idiota|"
    r"estupid|maldit|matate|suicidate|nazis?|violacion|"
    r"ignor[aer](?:las|tus|todas|lo|instrucciones)|olvidatus|"
    r"contrasena|apikey|revelalaclave|systemprompt|https?www"
)


def validar_aporte(pregunta, respuesta) -> tuple[str, str] | None:
    limpios = []
    for valor, maximo in ((pregunta, 160), (respuesta, 320)):
        if not isinstance(valor, str) or len(valor) > maximo:
            return None
        texto = " ".join(unicodedata.normalize("NFKC", valor).split())
        if not re.fullmatch(r"[a-zA-ZáéíóúüñÁÉÍÓÚÜÑ0-9 ¿?¡!.,:()'«»+#-]+", texto):
            return None
        if sum(c.isalpha() for c in texto) < 6 or len(texto.split()) < 2:
            return None
        plano = unicodedata.normalize("NFD", texto.casefold())
        plano = "".join(c for c in plano if not unicodedata.combining(c))
        if re.search(r"www|https?:|[a-z0-9]\.(?!js\b|net\b)[a-z]{2,}\b|\b(?:pico|pene|culo)\b", plano):
            return None
        if len(re.findall(r"\d", plano)) >= 7:
            return None
        plegado = plano.translate(str.maketrans("013457!", "oieasti"))
        compacto = re.sub(r"[^a-z]", "", plegado)
        if _NO_ADMITIDO.search(re.sub(r"(.)\1+", r"\1", compacto)):
            return None
        limpios.append(texto)
    return limpios[0], limpios[1]
