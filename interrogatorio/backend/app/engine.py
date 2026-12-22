"""Verdad del caso y reglas de los testimonios. Todo es determinista: sin IA.

Cómo se construye un caso
- Una sola persona cometió el crimen y es la única que reúne los tres rasgos
  que quedaron en la escena: tarjeta, mano y calzado.
- Quien lo hizo miente sobre dónde estaba a las 22:00 y otra persona vio que
  ese lugar estaba vacío. En difícil hay además un inocente que miente por un
  motivo que no tiene que ver con el crimen.
- En medio y difícil, la persona culpable también niega uno de sus rasgos
  hasta que se le muestra la prueba que lo registra.
- Los inocentes dicen la verdad sobre sus rasgos y todos la dicen sobre lo que
  vieron de otras personas.

`validate_case` comprueba estas garantías en cada caso que se genera.
"""

from __future__ import annotations

import random
import re
import unicodedata
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Difficulty = Literal["facil", "medio", "dificil"]
Topic = Literal["coartada", "testigo", "victima", "tarjeta", "mano", "calzado"]
Trait = Literal["tarjeta", "mano", "calzado"]

VERSION = 2
MAX_QUESTIONS = 25
MIN_QUESTIONS = 3
COST_QUESTION = 2
COST_UNCHECKED = 15
MIN_SCORE = 10
TRAITS: tuple[Trait, ...] = ("tarjeta", "mano", "calzado")

VALUES: dict[Trait, tuple[str, ...]] = {
    "tarjeta": ("roja", "azul", "verde"),
    "mano": ("izquierda", "derecha"),
    "calzado": ("suela lisa", "goma estriada", "taco metálico"),
}


class Theme(BaseModel):
    """Textos de un expediente. Los administradores pueden crear otros."""

    # Los largos se miden sin los espacios de los extremos.
    model_config = ConfigDict(str_strip_whitespace=True)

    slug: str = Field(min_length=3, max_length=40, pattern=r"^[a-z0-9_]+$")
    title: str = Field(min_length=3, max_length=80)
    victim: str = Field(min_length=3, max_length=60)
    scene: str = Field(min_length=3, max_length=80)
    summary: str = Field(min_length=20, max_length=400)
    motive: str = Field(min_length=10, max_length=200)
    object: str = Field(min_length=3, max_length=80)


class Fact(BaseModel):
    """Lo que un testimonio deja anotado en el cuadro de cotejo."""

    suspect_id: int
    topic: Topic
    value: str
    status: Literal["declarado", "cotejado", "confirmado", "desmentido"]


class Suspect(BaseModel):
    id: int
    name: str
    role: str
    personality: str
    room: str
    claim: str
    honest_alibi: bool
    alibi: str
    confronted: str
    secret: str
    traits: dict[Trait, str]
    lie_trait: Trait | None = None
    lie_value: str | None = None
    testimony: str
    testimony_facts: list[Fact] = []
    unlocks: list[int] = []
    about_victim: str


class Clue(BaseModel):
    id: int
    title: str
    detail: str
    kind: Literal["fisica", "testimonio"]
    trait: Trait | None = None
    value: str | None = None
    place: str | None = None
    initial: bool = False


class Case(BaseModel):
    version: int = VERSION
    seed: int
    slug: str
    difficulty: Difficulty
    title: str
    victim: str
    scene: str
    summary: str
    motive: str
    culprit_id: int
    suspects: list[Suspect]
    clues: list[Clue]
    timeline: list[str]
    truth: list[str]


class Reply(BaseModel):
    topic: Topic | None
    text: str
    charged: bool
    facts: list[Fact] = []
    unlocks: list[int] = []


CHARACTERS = [
    ("Elena Rojas", "administradora del hotel", "serena"),
    ("Tomás Vidal", "abogado", "arrogante"),
    ("Clara Fuentes", "periodista", "nerviosa"),
    ("Bruno Leiva", "chef", "cortante"),
    ("Inés Silva", "restauradora de arte", "amable"),
    ("Rafael Montt", "pianista del bar", "melancólico"),
    ("Olga Krauss", "huésped permanente", "altiva"),
    ("Samuel Ibáñez", "conserje nocturno", "minucioso"),
]

VOICES = {
    "serena": ("Con calma, se lo cuento. ", "Se lo explico. "),
    "arrogante": ("Anote bien, no pienso repetirlo. ", "La respuesta es obvia. "),
    "nerviosa": ("Perdón, me tiemblan las manos. ", "A ver… sí. "),
    "cortante": ("Rápido, que tengo trabajo. ", "Mire. "),
    "amable": ("Claro, ojalá le sirva. ", "Con gusto. "),
    "melancólico": ("Fue una noche larga. ", "Qué más da ya… "),
    "altiva": ("Nadie me había preguntado algo así. ", "Si insiste. "),
    "minucioso": ("Lo tengo anotado. ", "Se lo digo tal como fue. "),
}

BASE_THEMES = [
    Theme(
        slug="silencio",
        title="El silencio del Ónix",
        victim="Adrián Valdés",
        scene="la biblioteca del Hotel Ónix",
        summary=(
            "Adrián Valdés, auditor, llevaba tres días revisando las cuentas del "
            "hotel. Lo encontraron muerto en la biblioteca, con el cajón del "
            "escritorio abierto y vacío."
        ),
        motive="Valdés había descubierto un desfalco y pensaba denunciarlo al día siguiente",
        object="el informe de la auditoría",
    ),
    Theme(
        slug="restauracion",
        title="La última restauración",
        victim="Amalia Correa",
        scene="la galería privada del Hotel Ónix",
        summary=(
            "Amalia Correa, conservadora, iba a presentar un cuadro recién "
            "restaurado. Murió la noche anterior en la galería, frente a un marco "
            "sin su certificado."
        ),
        motive="Correa sabía que el cuadro era una copia y que alguien había vendido el original",
        object="el certificado de autenticidad",
    ),
    Theme(
        slug="habitacion317",
        title="La habitación 317",
        victim="Nicolás Ferrer",
        scene="la habitación 317 del Hotel Ónix",
        summary=(
            "Nicolás Ferrer pidió la 317 por una razón: detrás del armario había un "
            "archivo que nadie abría hacía veinte años. No alcanzó a contar lo que "
            "leyó."
        ),
        motive="Ferrer había encontrado las pruebas de una red de sobornos y quería publicarlas",
        object="el libro de transferencias",
    ),
    Theme(
        slug="ascensor",
        title="El ascensor de servicio",
        victim="Beatriz Lagos",
        scene="la sala de máquinas del Hotel Ónix",
        summary=(
            "Beatriz Lagos, ingeniera, vino a certificar el ascensor de servicio. "
            "Apareció sin vida en la sala de máquinas; en su carpeta faltaba una hoja."
        ),
        motive="Lagos iba a clausurar el ascensor y a revelar que alguien había falsificado las inspecciones",
        object="la hoja de inspección",
    ),
]

# (cómo se dice «en el lugar», nombre del lugar)
PLACES = [
    ("en la terraza", "La terraza"),
    ("en la cocina", "La cocina"),
    ("en el salón de té", "El salón de té"),
    ("en la bodega de vinos", "La bodega de vinos"),
    ("en la lavandería", "La lavandería"),
    ("en el jardín de invierno", "El jardín de invierno"),
]
PLACE_NAME = dict(PLACES)

# (lo que admite al ser confrontado, lo que se revela al cerrar el caso)
HARMLESS = [
    (
        "Estaba en la recepción, leyendo una carta que no era para mí. A las 22:00 "
        "contesté una llamada ahí: la centralita lo tiene registrado.",
        "Mintió por vergüenza: leía una carta ajena en la recepción.",
    ),
    (
        "Estaba en el teléfono del vestíbulo, empeñando un reloj de mi familia. La "
        "operadora puede confirmarle la hora.",
        "Mintió por vergüenza: estaba empeñando un reloj familiar por teléfono.",
    ),
    (
        "Estaba en el estacionamiento, despidiéndome de alguien que mi familia no "
        "acepta. El portero anotó la salida del auto a las 22:00.",
        "Mintió para proteger una relación que su familia no acepta.",
    ),
]
ORDINARY_SECRETS = [
    "Discutió con la víctima por una deuda pequeña y ya la había pagado.",
    "Buscaba trabajo en otro hotel y no quería que se supiera.",
    "Le había prometido a la víctima guardar un secreto familiar.",
    "Llevaba semanas sin poder pagar su cuenta del bar.",
]
ABOUT_VICTIM = [
    "Me debía dinero, sí. Lo conversamos en la tarde y quedamos en paz.",
    "Apenas nos saludábamos. Una vez cenamos en la misma mesa.",
    "Nos conocíamos hace años. No siempre estuvimos de acuerdo.",
    "Me pidió un favor esa mañana y se lo negué. Ahora me pesa.",
    "Le tenía respeto. Hacía preguntas incómodas, pero era su trabajo.",
]
TRAIT_ANSWER = {
    "tarjeta": "Esa noche me entregaron una tarjeta {v}.",
    "mano": "Escribo y hago todo con la mano {v}.",
    "calzado": "Llevaba zapatos con {v}.",
}
TRAIT_LIE = {
    "tarjeta": "¿Mi tarjeta? {v}, como la de tanta gente.",
    "mano": "Uso la mano {v}. No veo qué importa.",
    "calzado": "Unos zapatos cualquiera, con {v}.",
}
TRAIT_VALUE = {
    "tarjeta": "Tarjeta {v}",
    "mano": "Mano {v}",
    "calzado": "{v}",
}


def trait_label(trait: Trait, value: str) -> str:
    text = TRAIT_VALUE[trait].format(v=value)
    return text[0].upper() + text[1:]


def generate_case(
    seed: int, difficulty: Difficulty, theme: Theme | None = None
) -> Case:
    theme = theme or BASE_THEMES[seed % len(BASE_THEMES)]
    rng = random.Random(f"{VERSION}:{theme.slug}:{difficulty}:{seed}")
    count = {"facil": 3, "medio": 4, "dificil": 5}[difficulty]
    people = rng.sample(CHARACTERS, count)
    order = list(range(count))
    rng.shuffle(order)
    # Papeles: quien lo hizo, dos personas que estaban juntas, una sola y una
    # que miente por otro motivo (las dos últimas dependen de la dificultad).
    culprit, first, second = order[:3]
    loner = order[3] if count >= 4 else None
    liar = order[4] if count == 5 else None

    guilty = {t: rng.choice(VALUES[t]) for t in TRAITS}
    other = {t: [v for v in VALUES[t] if v != guilty[t]] for t in TRAITS}
    # Cuántos rasgos distintos tiene cada inocente: menos es más difícil.
    differences = {"facil": 2, "medio": 1, "dificil": 1}[difficulty]
    traits: dict[int, dict[Trait, str]] = {culprit: dict(guilty)}
    rotation = rng.sample(TRAITS, 3)
    for index, who in enumerate(order[1:]):
        mine = dict(guilty)
        for step in range(differences):
            t = rotation[(index + step) % 3]
            mine[t] = rng.choice(other[t])
        traits[who] = mine

    places = rng.sample([p[0] for p in PLACES], 4)
    together, false_place, alone, liar_place = places
    claims = {culprit: false_place, first: together, second: together}
    if loner is not None:
        claims[loner] = alone
    if liar is not None:
        claims[liar] = liar_place

    clues = [
        Clue(
            id=0,
            title="Lector de la puerta",
            detail=(
                f"A las 22:00 una tarjeta {guilty['tarjeta']} abrió {theme.scene}. "
                "El lector guarda el color, no el nombre."
            ),
            kind="fisica",
            trait="tarjeta",
            value=guilty["tarjeta"],
            initial=True,
        ),
        Clue(
            id=1,
            title="Tinta corrida",
            detail=(
                f"Falta {theme.object}. En el recibo que quedó, la tinta está "
                f"corrida como la deja quien escribe con la mano {guilty['mano']}."
            ),
            kind="fisica",
            trait="mano",
            value=guilty["mano"],
            initial=difficulty != "dificil",
        ),
        Clue(
            id=2,
            title="Pisada en la cera",
            detail=(
                "El piso estaba recién encerado y quedó una sola pisada: "
                f"{guilty['calzado']}."
            ),
            kind="fisica",
            trait="calzado",
            value=guilty["calzado"],
            initial=difficulty == "facil",
        ),
        Clue(
            id=3,
            title=f"{PLACE_NAME[false_place]}, sin nadie",
            detail=(
                f"{people[first][0]} vio las luces apagadas entre las 21:50 y las "
                "22:10. Ahí no había nadie."
            ),
            kind="testimonio",
            place=false_place,
        ),
    ]
    if liar is not None:
        clues.append(
            Clue(
                id=4,
                title=f"{PLACE_NAME[liar_place]}, sin nadie",
                detail=(
                    f"{people[second][0]} encontró la puerta con llave a las 22:00. "
                    "Ahí no había nadie."
                ),
                kind="testimonio",
                place=liar_place,
            )
        )

    def confirms(who: int) -> Fact:
        return Fact(
            suspect_id=who,
            topic="coartada",
            value=f"Estaba {together}",
            status="confirmado",
        )

    testimony: dict[int, tuple[str, list[Fact], list[int]]] = {
        first: (
            f"Estuve con {people[second][0]} {together} hasta que dieron la alarma. "
            f"Desde ahí se ve bien {PLACE_NAME[false_place][0].lower()}"
            f"{PLACE_NAME[false_place][1:]}: tenía las luces apagadas. No había nadie.",
            [confirms(second)],
            [3],
        ),
        second: (
            f"{people[first][0]} no se movió de mi lado."
            + (
                f" Antes de sentarme quise pasar por {PLACE_NAME[liar_place][0].lower()}"
                f"{PLACE_NAME[liar_place][1:]}, pero estaba con llave y vacío el lugar."
                if liar is not None
                else " No vi pasar a nadie más."
            ),
            [confirms(first)],
            [4] if liar is not None else [],
        ),
        culprit: (
            f"Cuando dieron la alarma vi salir a {people[first][0]} y a "
            f"{people[second][0]} juntos, {together.replace('en ', 'desde ', 1)}. "
            "Más no le puedo decir.",
            [confirms(first), confirms(second)],
            [],
        ),
    }
    if loner is not None:
        testimony[loner] = (
            "Fui de los primeros en llegar a la escena. El piso estaba encerado y "
            "había una pisada marcada. Nadie la había anotado.",
            [],
            [2],
        )
    if liar is not None:
        testimony[liar] = (
            "Recogí un recibo del suelo antes de que lo pisaran. Tenía la tinta "
            "corrida. Se lo entrego.",
            [],
            [1],
        )

    lie_trait = rng.choice(TRAITS) if difficulty != "facil" else None
    secrets = rng.sample(ORDINARY_SECRETS, 4)
    victim_lines = rng.sample(ABOUT_VICTIM, 5)
    # Dos personas mencionan lo que falta: orienta, pero no resuelve el caso.
    aware = {culprit, rng.choice(order[1:])}
    suspects = []
    for i, (name, role, personality) in enumerate(people):
        place = claims[i]
        if i == culprit:
            alibi = f"A las 22:00 estaba {place}, a solas."
            confronted = (
                f"Está bien, no estaba {place}. Salí a caminar y nadie me vio. "
                "Sé cómo suena, por eso no lo dije."
            )
            secret = f"Entró en la escena a las 22:00 y se llevó {theme.object}."
        elif i == liar:
            alibi = f"A las 22:00 estaba {place}, a solas."
            admission, secret = rng.choice(HARMLESS)
            confronted = f"Tiene razón, no estaba {place}. {admission}"
        elif i == loner:
            alibi = f"A las 22:00 estaba {place}, a solas. No tengo quién lo confirme."
            confronted = ""
            secret = secrets[i % 4]
        else:
            partner = people[second if i == first else first][0]
            alibi = f"A las 22:00 estaba {place} con {partner}."
            confronted = ""
            secret = secrets[i % 4]
        suspects.append(
            Suspect(
                id=i,
                name=name,
                role=role,
                personality=personality,
                room=str(rng.randrange(1, 5) * 100 + 2 + i * 3),
                claim=place,
                honest_alibi=i not in (culprit, liar),
                alibi=alibi,
                confronted=confronted,
                secret=secret,
                traits=traits[i],
                lie_trait=lie_trait if i == culprit else None,
                lie_value=rng.choice(other[lie_trait])
                if i == culprit and lie_trait
                else None,
                testimony=testimony[i][0],
                testimony_facts=testimony[i][1],
                unlocks=testimony[i][2],
                about_victim=victim_lines[i]
                + (
                    f" Que tenía {theme.object} no era un secreto para nadie."
                    if i in aware
                    else ""
                ),
            )
        )

    case = Case(
        seed=seed,
        slug=theme.slug,
        difficulty=difficulty,
        title=theme.title,
        victim=theme.victim,
        scene=theme.scene,
        summary=theme.summary,
        motive=theme.motive,
        culprit_id=culprit,
        suspects=suspects,
        clues=clues,
        timeline=[
            f"21:40: Alguien del servicio ve con vida a {theme.victim}.",
            f"22:00: Una tarjeta abre {theme.scene}.",
            "22:10: Encuentran el cuerpo y dan la alarma.",
        ],
        truth=[
            f"21:50: {people[culprit][0]} se aparta del grupo. {PLACE_NAME[false_place]} está sin nadie.",
            f"22:00: Abre {theme.scene} con su tarjeta {guilty['tarjeta']}.",
            f"22:05: Se lleva {theme.object} y deja una pisada en la cera: {guilty['calzado']}.",
            "22:10: Dan la alarma. Vuelve con los demás e inventa dónde estuvo.",
        ],
    )
    validate_case(case)
    return case


def matches(case: Case, suspect: Suspect) -> int:
    guilty = case.suspects[case.culprit_id].traits
    return sum(suspect.traits[t] == guilty[t] for t in TRAITS)


def validate_case(case: Case) -> None:
    ids = [s.id for s in case.suspects]
    if ids != list(range(len(ids))) or case.culprit_id not in ids:
        raise ValueError("Sospechosos inválidos")
    if [s.id for s in case.suspects if matches(case, s) == 3] != [case.culprit_id]:
        raise ValueError("La solución no es única")
    physical = {c.trait: c.value for c in case.clues if c.kind == "fisica"}
    if physical != case.suspects[case.culprit_id].traits:
        raise ValueError("Las pruebas no describen a quien lo hizo")
    honest_unlocks = {
        clue for s in case.suspects if s.id != case.culprit_id for clue in s.unlocks
    }
    if any(not c.initial and c.id not in honest_unlocks for c in case.clues):
        raise ValueError("Hay una prueba imposible de encontrar")
    places = {c.place for c in case.clues if c.place}
    for s in case.suspects:
        if s.honest_alibi == (s.claim in places):
            raise ValueError("Una coartada y los testimonios no calzan")
    if len(case.suspects) * 4 > MAX_QUESTIONS:
        raise ValueError("No alcanzan las preguntas")


def initial_clues(case: Case) -> list[int]:
    return [c.id for c in case.clues if c.initial]


def public_clue(clue: Clue) -> dict:
    return clue.model_dump(include={"id", "title", "detail", "kind", "trait", "value"})


def public_case(case: Case, found: list[int]) -> dict:
    """Lo único del caso que sale del servidor mientras la partida sigue abierta."""
    return {
        "version": case.version,
        "difficulty": case.difficulty,
        "title": case.title,
        "victim": case.victim,
        "scene": case.scene,
        "summary": case.summary,
        "timeline": case.timeline,
        "suspects": [
            s.model_dump(include={"id", "name", "role", "personality", "room"})
            for s in case.suspects
        ],
        "clues": [public_clue(c) for c in case.clues if c.id in found],
        "physical_total": sum(c.kind == "fisica" for c in case.clues),
    }


def normalize(message: str) -> str:
    text = unicodedata.normalize("NFD", message.casefold())
    return "".join(c for c in text if unicodedata.category(c) != "Mn")


# El orden importa: los temas concretos van antes que los generales.
TOPIC_PATTERNS: list[tuple[Topic, str]] = [
    ("calzado", r"\b(zapat|calzad|suela|pisad|huella|botas?\b|tacos?\b|tacon)"),
    ("tarjeta", r"\b(tarjeta|llave|cerradura|color|acceso|lector)"),
    ("mano", r"\b(manos?\b|zurd|diestr|escrib|izquierd|derech|tinta)"),
    (
        "coartada",
        r"(\bcoartada|\bdonde (estab|estuv|te encontr|se encontr|andab|fue)"
        r"|\bque (hacia|hizo|estaba[sn]? haciendo)|\bcon quien|\bcontigo\b|\bcon usted\b)",
    ),
    (
        "victima",
        r"\b(victima|muert[oa]|relacion|conoci|conoce|discut|pelea|motivo|deuda|enemi|odiab)",
    ),
    (
        "testigo",
        r"\b(vio|viste|vieron|visto|observ|escuch|oyo|oiste|noto|notaste|testig|alguien"
        r"|sospech|rar[oa]|extran|otras? persona|los demas)",
    ),
    ("coartada", r"(\bdonde\b|\b22\b|\blas diez\b|\bnoche\b|\bhora\b|\blugar\b)"),
]
CONFESSION = re.compile(
    r"\b(confies|culpable|asesin|mataste|mato\b|fuiste tu|fue usted)"
)

NOT_UNDERSTOOD = (
    "No sé qué me está preguntando. Pregúnteme dónde estaba, qué vi, cómo me "
    "llevaba con la víctima, o por mi tarjeta, mi mano o mis zapatos."
)
NO_CONFESSION = "Si tiene una prueba, muéstremela. No voy a hacer su trabajo."


def detect_topic(message: str, victim: str = "") -> Topic | None:
    text = normalize(message)
    for topic, pattern in TOPIC_PATTERNS:
        if re.search(pattern, text):
            return topic
        if topic == "coartada" and any(
            re.search(rf"\b{re.escape(part)}\b", text)
            for part in normalize(victim).split()
        ):
            return "victima"
    return None


def answer(
    case: Case,
    suspect_id: int,
    message: str,
    clue_id: int | None = None,
    history: list[dict] | None = None,
    topic: Topic | None = None,
) -> Reply:
    """Respuesta de un sospechoso. No modifica nada: quien llama guarda el avance."""
    s = next((x for x in case.suspects if x.id == suspect_id), None)
    if s is None:
        raise ValueError("Sospechoso inexistente")
    clue = next((c for c in case.clues if c.id == clue_id), None)
    if clue is not None:
        topic = clue.trait or "coartada"
    else:
        topic = topic or detect_topic(message, case.victim)
    if topic is None:
        text = (
            NO_CONFESSION if CONFESSION.search(normalize(message)) else NOT_UNDERSTOOD
        )
        return Reply(topic=None, text=text, charged=False)

    # Lo que esta persona ya contestó no vuelve a costar una pregunta.
    previous = [
        h
        for h in history or []
        if h["suspect_id"] == suspect_id and h.get("topic") == topic
    ]
    same = [h for h in previous if h.get("clue_id") == clue_id]
    admitted = [
        h
        for h in previous
        if any(
            f["suspect_id"] == suspect_id and f["status"] in ("cotejado", "desmentido")
            for f in h.get("facts", [])
        )
    ]
    repeated = same or (admitted if clue is None else [])
    if repeated:
        return Reply(topic=topic, text=repeated[-1]["answer"], charged=False)

    # El modo de hablar se nota al empezar y a mitad de camino; en cada frase cansa.
    spoken = sum(h["suspect_id"] == suspect_id for h in history or [])
    first, later = VOICES.get(s.personality, ("", ""))
    voice = {0: first, 3: later}.get(spoken, "")

    def reply(text: str, facts: list[Fact], unlocks: list[int] | None = None):
        return Reply(
            topic=topic,
            text=voice + text,
            charged=True,
            facts=facts,
            unlocks=unlocks or [],
        )

    def fact(value: str, status) -> Fact:
        return Fact(suspect_id=s.id, topic=topic, value=value, status=status)

    if topic in TRAITS:
        lying = clue is None and s.lie_trait == topic and s.lie_value
        value = s.lie_value if lying else s.traits[topic]
        template = (TRAIT_LIE if lying else TRAIT_ANSWER)[topic]
        text = template.format(v=value)
        text = text.replace(f"? {value}", f"? {value[0].upper()}{value[1:]}")
        if clue is not None and any(
            f["value"] != trait_label(topic, value)
            for h in previous
            for f in h.get("facts", [])
        ):
            text = "Antes le dije otra cosa, lo sé. " + text
        status = "declarado" if clue is None else "cotejado"
        return reply(text, [fact(trait_label(topic, value), status)])
    if topic == "victima":
        return reply(s.about_victim, [])
    if topic == "testigo":
        return reply(s.testimony, s.testimony_facts, s.unlocks)
    if clue is None:
        return reply(s.alibi, [fact(f"Dice que estaba {s.claim}", "declarado")])
    if not previous:
        # Si no, bastaría mostrar el testimonio a todos, gratis, para dar con quien mintió.
        return Reply(
            topic=topic,
            text=voice + "Primero pregúnteme dónde estaba y después me muestra eso.",
            charged=False,
        )
    if clue.place == s.claim:
        return reply(s.confronted, [fact(f"No estaba {s.claim}", "desmentido")])
    return Reply(
        topic=topic,
        text=voice + "Yo no dije que estuviera ahí. Ese testimonio no habla de mí.",
        charged=False,
    )


def checked_traits(case: Case, history: list[dict], suspect_id: int) -> set[str]:
    by_id = {c.id: c for c in case.clues}
    return {
        by_id[h["clue_id"]].trait
        for h in history
        if h["suspect_id"] == suspect_id
        and h.get("clue_id") in by_id
        and by_id[h["clue_id"]].trait
    }


def score(case: Case, questions: int, history: list[dict]) -> dict:
    """Puntaje de una acusación correcta, con su detalle para mostrarlo."""
    unchecked = 3 - len(checked_traits(case, history, case.culprit_id))
    total = 100 - questions * COST_QUESTION - unchecked * COST_UNCHECKED
    return {
        "total": max(MIN_SCORE, total),
        "questions_cost": questions * COST_QUESTION,
        "unchecked": unchecked,
        "unchecked_cost": unchecked * COST_UNCHECKED,
    }
