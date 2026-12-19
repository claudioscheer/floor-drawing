"""Reproducible, balanced EN/PT/ES edits. Split by phrase family before sampling."""

import math
import random
from collections import Counter
from itertools import product

LABELS = [
    "other",
    "height",
    "left",
    "right",
    "up",
    "down",
    "addRoom",
    "addFloor",
    "rotate",
    "width",
    "depth",
    "decline",
    "addItem",
    "connect",
    "addOpening",
]
SPLIT_SIZES = (3000, 60, 100)
LANGS = ("en", "pt", "es")
# Each family ends with separate validation and test patterns.
MOVE = [
    "move @ # ~|slide @ ~ by #|shift @ # ~|move @ by # ~|take @ # ~|nudge @ ~ #|push @ # ~|@ # ~|place @ # further ~|move # ~|drag @ # ~|reposition @ # ~|@ needs to go # ~|scoot @ ~ by #",
    "mova @ # ~|mover @ # ~|desloque @ ~ em #|arraste @ # ~|empurre @ # ~|coloque @ # ~|leva @ # ~|@ # ~|mover # ~|move @ # ~|deslocar @ # ~|puxe @ # ~|quero @ # mais ~|reposicione @ # ~",
    "mueve @ # ~|mover @ # ~|desplaza @ ~ #|arrastra @ # ~|empuja @ # ~|pon @ # ~|lleva @ # ~|@ # ~|mover # ~|mueve @ ~ #|desplazar @ # ~|corre @ # ~|quiero @ # más ~|reubica @ # ~",
]
HEIGHT = [
    "make @ # high|set the height of @ to #|@ should be # tall|height #|set ceiling height to #|@ height #|resize @ to # tall|change height to #|make @ # tall|# high|give @ a height of #|set @ to # high|raise the ceiling to #|adjust the height of @ to #|@ needs # of height",
    "deixe @ com # de altura|altura de @ #|altura #|defina a altura de @ para #|pé-direito de #|@ com altura de #|alterar altura para #|mude a altura para #|ajuste o pé direito para #|@ com # de altura|altura do teto #|coloque @ com # de altura|aumentar altura para #|quero @ com altura de #|a altura de @ deve ser #",
    "haz @ de # de alto|altura de @ #|altura #|ajusta la altura de @ a #|altura del techo #|@ con altura de #|cambiar altura a #|pon la altura en #|ajusta el techo a #|@ de # de altura|techo a #|dale a @ una altura de #|subir altura a #|quiero @ con una altura de #|la altura de @ debe ser #",
]
ROOM = [
    "add a % with &|make a % with &|create a # by $ % with &|draw a % with &|design a % with &|build a furnished %|add a %|create a % # x $|give me a % with &|add a # by $ %|put & in a new %|make room for a % with &|lay out a % containing &|I need a new % including &",
    "adicione um % com &|crie um % com &|criar % de # por $ com &|desenhe % com &|faça % com &|monte % com móveis|adicionar %|crie % # x $|quero % com &|adicione % de # por $|coloque & em um novo %|cria % com &|projete % incluindo &|preciso de % que tenha &",
    "añade un % con &|crea un % con &|crear % de # por $ con &|dibuja % con &|haz % con &|agrega % con muebles|añadir %|crea % # x $|quiero % con &|agrega % de # por $|pon & en un nuevo %|crea % con &|diseña % incluyendo &|necesito % que tenga &",
]
FLOOR = [
    "add a floor|add a new story|build a furnished floor|add a floor with % and ^|create a new level with % and ^|add another floor|create an empty floor|add a storey with %|make a floor with % and ^|create a furnished floor|add a second floor|draw an entire floor with % and ^|design a new storey including % and ^|I need another level with % and ^",
    "adicione um andar|crie outro pavimento|monte um andar mobiliado|adicione um andar com % e ^|crie um nível com % e ^|adicionar outro andar|criar andar vazio|adicione um andar com %|faça um andar com % e ^|crie um andar mobiliado|adicione o segundo andar|desenhe um andar inteiro com % e ^|projete um pavimento incluindo % e ^|preciso de outro andar com % e ^",
    "añade un piso|crea otra planta|construye una planta amueblada|agrega un piso con % y ^|crea un nivel con % y ^|añadir otro piso|crear planta vacía|añade una planta con %|haz un piso con % y ^|crea un piso amueblado|agrega un segundo piso|dibuja un piso entero con % y ^|diseña una planta incluyendo % y ^|necesito otro nivel con % y ^",
]
# Multi-axis resize and ambiguous size language still need the original decoder.
OTHER = [
    "reduce the size of @ to #|size #|resize @ to # x $|resize @ to #|dimensions # by $|adjust @ to # x $|make @ # by $|change the size to #|change dimensions to # by $|set size to #",
    "reduza o tamanho de @ para #|tamanho #|redimensionar @ para # por $|redimensione @ para #|dimensões # por $|ajuste @ para # x $|deixe @ com # por $|mude o tamanho para #|troque as dimensões para # por $|defina o tamanho para #",
    "reduce el tamaño de @ a #|tamaño #|ajusta @ a # por $|redimensiona @ a #|dimensiones # por $|ajusta @ a # x $|pon @ de # por $|cambia el tamaño a #|cambia las dimensiones a # por $|define el tamaño de #",
]
ADD_ITEM = [
    "add !|place a !|add a !|put a !|add one !|give me a !|put a ! in the %|add ! to my %|place a ! inside the %|put a ! here|I need a !|place !|add ! and ?|add &|add a ! to the selected room|put a ! in this %|place ! in my %|I need ! in the %",
    "adicione !|coloque !|adicionar !|ponha !|adicione uma !|adicione um !|coloque uma !|coloque um !|quero !|ponha ! no %|adicionar ! em %|coloque ! em %|ponha ! aqui|adicione ! e ?|adicione &|quero uma !|ponha ! dentro de %|preciso de ! em %",
    "agrega !|coloca !|añade !|pon !|añade una !|agrega una !|añade un !|pon una !|quiero !|pon ! en %|añadir ! en %|agrega ! en %|pon ! aquí|agrega ! y ?|añade &|pon un !|coloca ! dentro de %|necesito ! en %",
]
CONNECT = [
    "add *|create *|build *|put *|add * here|add * to the next floor|place * in the %|add * to floor ~|connect floors ~ and ^ with *|create * from floor ~ to floor ^|add * between floors ~ and ^|place * by the %|add * with stops at ~ and ^|build * in the %|install * between ~ and ^|put * on floor ~ near the %",
    "adicione *|crie *|construa *|coloque *|adicione * aqui|adicione * para o próximo andar|coloque * em %|adicione * até o andar ~|ligue os andares ~ e ^ com *|crie * do andar ~ ao ^|adicione * entre os andares ~ e ^|coloque * perto de %|adicione * com paradas em ~ e ^|construa * em %|instale * entre ~ e ^|ponha * no andar ~ perto de %",
    "añade *|crea *|construye *|pon *|añade * aquí|añade * al siguiente piso|pon * en %|agrega * al piso ~|conecta los pisos ~ y ^ con *|crea * del piso ~ al ^|añade * entre los pisos ~ y ^|pon * cerca de %|añade * con paradas en ~ y ^|construye * en %|instala * entre ~ y ^|coloca * en el piso ~ cerca de %",
]
OPENING = [
    "add *|create *|place *|add * here|add * to the %|add * # wide|place * on the wall|draw *|add * in this %|add * of #|put * in the %|place * of # in the %|give the % * of #",
    "adicione *|crie *|coloque *|adicione * aqui|adicione * em %|adicione * de #|coloque * na parede|desenhe *|adicione * neste %|crie * de #|ponha * em %|coloque * de # em %|quero * de # em %",
    "añade *|crea *|coloca *|añade * aquí|agrega * en %|añade * de #|coloca * en la pared|dibuja *|añade * en este %|crea * de #|pon * en %|coloca * de # en %|quiero * de # en %",
]
LINKS = [
    "stairs|a staircase|a stairway|an elevator|a lift|an elevator shaft|a flight of stairs|straight stairs",
    "escadas|uma escada|um elevador|elevador|escada|uma escada reta",
    "escaleras|una escalera|un ascensor|un elevador|ascensor|una escalera recta",
]
APERTURES = ["a door|a window|one door|one window","uma porta|uma janela|porta|janela","una puerta|una ventana|puerta|ventana"]
SHORT_ROOMS = [
    "create a %|draw a %|add one %|build a %|add a new %|create a new %|make a %|add a furnished %|create a furnished %|add an empty %|design a %|add a cozy % with &|add a % with *|create a % with ! and *",
    "crie um %|adicione um %|criar um %|quero um %|desenhe um %|faça um %|monte um %|adicione % mobiliado|crie % mobiliado|crie um % vazio|adicionar um %|crie % com mesa e !|crie % com *|adicione % com ! e *",
    "crea un %|añade un %|agrega un %|quiero un %|dibuja un %|haz un %|crear un %|añade % amueblado|crea % amueblado|crea un % vacío|diseña un %|agrega % con &|crea % con *|añade % con ! y *",
]
NEGATIVES = [
    "do not add !|never add *|do not create a %|how tall is @|how high is @|what height is @|can I move @ # ~|never push @ # ~|don't slide @ # ~|what if I move @ # ~|move @ # ~ and make it # high|move @ # ~ and change its width to $|is there a ! in the %|move @ # northeast",
    "não adicione !|nunca adicione *|não crie um %|qual a altura de @|quanto mede @|qual é a altura de @|posso mover @ # ~|nunca empurre @ # ~|não deslize @ # ~|e se eu mover @ # ~|mova @ # ~ e deixe com # de altura|mova @ # ~ e mude a largura para $|existe ! em %|mova @ # para nordeste",
    "no añadas !|nunca agregues *|no crees un %|cuánto mide @|qué altura tiene @|cuál es la altura de @|puedo mover @ # ~|nunca empujes @ # ~|no deslices @ # ~|y si muevo @ # ~|mueve @ # ~ y pon # de altura|mueve @ # ~ y cambia el ancho a $|hay ! en %|mueve @ # al noreste",
]
ROTATE = [
    "rotate @ :|rotate :|turn @ :|spin @ by :|rotate @ by : ~|rotate @ : counterclockwise|turn @ clockwise :|rotate @ left|rotate @ right|rotate @ clockwise by :|give @ a : turn|turn @ : to the left|apply a rotation of : to the selection|turn this piece through :",
    "gire @ :|girar :|rode @ :|rotacione @ em :|gire @ : ~|rode @ : no sentido anti-horário|gire @ em :|gire @ para a esquerda|gire @ para a direita|rotacionar @ :|rotação de :|gire : para a esquerda|aplique à seleção um giro de :|quero uma rotação de :",
    "gira @ :|girar :|rota @ :|gire @ :|gira @ : ~|rota @ : en sentido antihorario|girar @ :|gira @ a la izquierda|gira @ a la derecha|rotar @ :|rotación de :|gira : a la izquierda|aplica a la selección un giro de :|quiero una rotación de :",
]
WIDTH = [
    "make @ # wide|width #|change the width of @ to #|set width to #|set @ to # wide|@ should be # wide|set the width of @ to #|give @ a width of #|adjust the width to #|@ width #|width of @ #|I want @ # wide",
    "deixe @ com # de largura|largura #|ajuste a largura de @ para #|largura de #|mude a largura para #|@ com # de largura|defina a largura de @ em #|largura de @ #|quero # de largura|@ largura #|largura total #|a largura de @ deve ser #",
    "haz @ de # de ancho|ancho #|ajusta el ancho de @ a #|cambia el ancho a #|ancho de #|@ con # de ancho|define el ancho de @ en #|ancho de @ #|quiero # de ancho|@ ancho #|anchura total #|el ancho de @ debe ser #",
]
DEPTH = [
    "make @ # deep|depth #|change the depth of @ to #|set depth to #|set @ to # deep|@ should be # deep|set the depth of @ to #|give @ a depth of #|adjust depth to #|@ depth #|depth of @ #|I want @ # deep",
    "deixe @ com # de profundidade|profundidade #|ajuste a profundidade de @ para #|profundidade de #|mude a profundidade para #|@ com # de fundo|defina a profundidade de @ em #|profundidade de @ #|quero # de fundo|@ profundidade #|fundo de #|a profundidade de @ deve ser #",
    "haz @ de # de fondo|fondo #|ajusta el fondo de @ a #|cambia la profundidad a #|profundidad de #|@ con # de fondo|define el fondo de @ en #|fondo de @ #|quiero # de fondo|@ profundidad #|profundidad total #|el fondo de @ debe ser #",
]
# Parallel minimal contrasts: a measurement alone must not override negation,
# an information question, an invalid unit, or an unsupported second action.
DECLINE = [
    "don't move @ # ~|never move @ # ~|do not rotate @ :|don't add a % with !|never create a floor with %|is @ # high|how wide is @|what is # ~ of @|is there a %|how many %s are on this floor|move @ # northwest|move @ # ~ and rotate :|move @ # ~ then paint it|make @ # wider|increase its height by #|add a circular % with !|add a % and a garage|add a ! and a dragon|add multiple !|move @ -# ~|move @ # ~ unless it overlaps|create a % with a spaceship|add a floor below the %|move @ 1/2 m ~|add a % with a ! and a dragon|shift @ # diagonally|rotate @ : and move # ~|is @ # wide|do not change height to #|add a triangular % with !|never slide @ # ~|how tall is @ in the %|move @ # southwest|move @ # ~ and resize it to $|create a round % with !",
    "não mova @ # ~|nunca mova @ # ~|não gire @ :|não crie % com !|nunca crie um andar com %|@ tem # de altura|qual é a largura de @|o que está # ~ de @|existe um %|quantos %s tem no andar|mova @ # para noroeste|mova @ # ~ e gire :|mova @ # ~ depois pinte|deixe @ # mais largo|aumente a altura em #|crie % circular com !|adicione % e uma garagem|adicione ! e um dragão|adicione vários !|mova @ -# ~|mova @ # ~ se couber|crie % com nave espacial|adicione um andar abaixo de %|mova @ 1/2 m ~|crie % com ! e um dragão|mova @ # na diagonal|gire @ : e mova # ~|@ tem # de largura|não altere a altura para #|crie % triangular com !|nunca arraste @ # ~|qual é a altura de @ em %|mova @ # para sudoeste|mova @ # ~ e redimensione para $|crie % redondo com !",
    "no muevas @ # ~|nunca muevas @ # ~|no gires @ :|no agregues % con !|nunca crees un piso con %|@ mide # de alto|cuál es el ancho de @|qué hay # ~ de @|hay un %|cuántos %s hay en la planta|mueve @ # al noroeste|mueve @ # ~ y gira :|mueve @ # ~ y luego pinta|haz @ # más ancho|aumenta la altura en #|crea % circular con !|agrega % y un garaje|añade ! y un dragón|añade varios !|mueve @ -# ~|mueve @ # ~ si cabe|crea % con nave espacial|añade un piso debajo de %|mueve @ 1/2 m ~|crea % con ! y un dragón|desplaza @ # en diagonal|gira @ : y mueve # ~|@ mide # de ancho|no cambies la altura a #|crea % triangular con !|nunca arrastres @ # ~|cuál es la altura de @ en %|mueve @ # al suroeste|mueve @ # ~ y ajusta a $|crea % redondo con !",
]
DIRECTIONS = [
    [
        "left|to the left|leftward",
        "right|to the right|rightward",
        "up|upwards|upward",
        "down|downwards|downward",
    ],
    [
        "à esquerda|para a esquerda|pra esquerda",
        "à direita|para a direita|pra direita",
        "para cima|pra cima|acima",
        "para baixo|pra baixo|abaixo",
    ],
    [
        "a la izquierda|hacia la izquierda|izquierda",
        "a la derecha|hacia la derecha|derecha",
        "hacia arriba|arriba|para arriba",
        "hacia abajo|abajo|para abajo",
    ],
]
ROOMS = [
    "bedroom|office|kitchen|living room|bathroom|dining room|room",
    "quarto|escritório|cozinha|sala de estar|banheiro|sala de jantar|cômodo",
    "dormitorio|oficina|cocina|sala de estar|baño|comedor|habitación",
]
ITEMS = [
    "bed|wardrobe|desk|sofa|chair|plant|rug|armchair|coffee table|nightstand|sink|stove|dining table|bathtub|toilet|counter|TV unit",
    "cama|guarda-roupa|escrivaninha|sofá|cadeira|planta|tapete|poltrona|mesa de centro|mesa de cabeceira|pia|fogão|mesa de jantar|banheira|vaso sanitário|bancada|rack de TV",
    "cama|armario|escritorio|sofá|silla|planta|alfombra|sillón|mesa de centro|mesita de noche|fregadero|estufa|mesa de comedor|bañera|inodoro|encimera|mueble de TV",
]


SUFFIXES = [
    ["in Spanish", "in Portuguese", "in English"],
    ["em espanhol", "em português", "em inglês"],
    ["en español", "en portugués", "en inglés"],
]
ROOM_VARIANTS = [
    "add an % with a !|add a % with a !|create an % with a plant|add an office with &|make an office with a ! and a plant|create a % with a ! and a plant|add a #×$ % with !|create an office with a plant and !",
    "crie um % com !|adicione um % com uma planta|crie um escritório com &|adicione um escritório com uma planta|faça um escritório com ! e uma planta|crie % com ! e uma planta|adicione % de #×$ com !|monte um escritório com uma planta e !",
    "crea una % con !|añade una % con una planta|crea una oficina con &|añade una oficina con una planta|haz una oficina con ! y una planta|crea una % con ! y una planta|añade % de #×$ con !|crea una oficina con un escritorio, una silla y una planta",
]
FLOOR_VARIANTS = [
    "add a floor with two %s and a ^|add a new floor with a % and a ^|add a level with three %s|create a floor with a %",
    "adicione um andar com dois %s e um ^|crie um novo andar com % e ^|crie um piso com três %s|crie um andar com %",
    "añade una planta con dos %s y un ^|añade una planta con una % y una ^|crea un piso con tres %s|crea un nivel con %",
]


# Contrast creating a new space with placing an item inside an existing one.
# Retain the same validation and test families across training runs.
EXPANSION = {
    "addRoom": [
        "add a new % with a !|create a new % with !|add a new % with ! and ?|create a room with a !|draw a new room with !|put a ! in a new %|I want a % with &|I need a % with a !|add a % with a ! and two ?s|create a % with a # window|add a furnished % with *",
        "adicione um novo % com !|crie um novo % com !|quero um % com ! e ?|faça um cômodo com !|crie um quarto com !|coloque ! em um novo %|preciso de um % com &|quero um % com !|adicione % com ! e duas cadeiras|monte um % com *|crie % mobiliado com *",
        "añade un nuevo % con !|crea un nuevo % con !|agrega una habitación con ! y ?|haz una habitación con !|crea un dormitorio con !|coloca ! en un nuevo %|quiero un % con &|necesito un % con !|agrega un % con ! y dos sillas|dibuja un % con *|crea un % amueblado con *",
    ],
    "addItem": [
        "put a ! inside this %|place ! in the selected %|I want a !|we need a ! here|could you add ! to this %|add ! in the %|add a ! in my %|give me a ! in this %|place ! and ? in the %|bring ! to the %|put ! in this %|place two !s|add two !s",
        "preciso de uma !|preciso de um !|quero ! neste %|quero ! no %|adicione ! neste %|coloque ! no %|coloque ! na %|coloque ! dentro do %|ponha ! e ? em %|preciso de ! no %|preciso de ! na %|adicione duas !s|coloque dois !s",
        "necesito una !|necesito un !|quiero ! en este %|quiero ! en el %|añade ! en el %|coloca ! en la %|coloca ! dentro del %|dame ! en %|pon ! y ? en %|necesito ! en el %|necesito ! en la %|añade dos !s|agrega dos !s",
    ],
    "addOpening": [
        "put * of # in this %|add * of # to my %|I need * in this %|I want * # wide|create * of # on this wall|add * to this %|give me * # wide in the %|put * on the wall|add * to the selected %|add * of # in my %",
        "ponha * de # neste %|adicione * de # no %|preciso de * neste %|eu quero * de #|crie * de # na parede|adicione * para %|coloque * de # no %|adicione * na parede|abra * no %|faça * de # em um %",
        "pon * de # en este %|añade * de # en el %|necesito * en este %|yo quiero * de #|crea * de # en la pared|agrega * al %|coloca * de # en el %|pon * en la pared|abre * en %|haz * de # en un %",
    ],
    "decline": [
        "never nudge @ # ~|do not slide @ # ~|how high is @ in this room|how much space is ~ of @|is a ! taller than #|move @ # ~ and set the depth to $|move @ # ~ and set the height to $|move @ # ~ and resize @|slide @ # west|is there a ! near @|does the % have !|move @ # east|leave @ alone|please keep @ at #",
        "nunca deslize @ # ~|não empurre @ # ~|quanto mede @ neste cômodo|qual o tamanho de @|qual a altura de @ neste %|mova @ # ~ e defina a largura de $|mova @ # ~ e ajuste a altura para $|mova @ # ~ e redimensione @|deslize @ # para oeste|tem ! perto de @|o % tem !|mova @ # para leste|não altere @|deixe @ como está",
        "nunca deslices @ # ~|no empujes @ # ~|cuánto mide @ en este cuarto|qué tamaño tiene @|qué altura tiene @ en este %|mueve @ # ~ y cambia su profundidad a $|mueve @ # ~ y pon la altura en $|mueve @ # ~ y redimensiona @|desliza @ # al oeste|hay ! cerca de @|el % tiene !|mueve @ # al este|no cambies @|deja @ como está",
    ],
    "connect": [
        "add * for all floors|place * between levels ~ and ^|I need * in this %|build * to floor ~|add * from ~ to ^|put * in the %|create * on floor ~ by the %|add * through every floor",
        "adicione * em todos os andares|coloque * entre os pisos ~ e ^|preciso de * em %|monte * até o andar ~|adicione * do ~ ao ^|ponha * em %|crie * no andar ~ em %|coloque * para todos os andares",
        "añade * en todos los pisos|coloca * entre los niveles ~ y ^|necesito * en %|haz * hasta el piso ~|agrega * del ~ al ^|pon * en el %|crea * en el piso ~ en %|coloca * para todos los pisos",
    ],
}

# A short request should retain its meaning with and without an active room.
# Include near neighbors of the catalog prompts, never the reserved prompts.
SHORT = {
    "addItem": [
        "add a ! here|add a ! please|put a !|place one !|add !|add another !|give me one !|please place a !|place a ! here|put a ! here|add a ! in this room|I need a ! here|add two !s here|add a ! and a ?|furnish this room|furnish the selected %",
        "coloque ! aqui|adicione ! aqui|adicione uma !|quero um !|quero uma !|coloque um !|ponha !|adicione ! por favor|preciso de ! aqui|coloque ! e ?|adicione ! e ? aqui|mobilie este cômodo|mobilie o %",
        "agrega ! aquí|añade ! aquí|pon un !|pon una !|agrega una !|añade un !|quiero !|añade ! por favor|necesito ! aquí|pon ! y ?|añade ! y ? aquí|amuebla esta habitación|amuebla el %",
    ],
    "addRoom": [
        "add a % here|add a % please|add a new % here|build a % here|create one %|create a % here|create a new % with one !|add a % with a single !|draw one %|add a % with !|add a % with two !s|design a % with one !|I need a %|I want a %|give me a %|please create a %|add a furnished % here|make a % here|build a new %|give me a % with &",
        "adicione um % aqui|adicione % por favor|monte um % aqui|faça um novo %|crie um % aqui|criar novo %|crie % com uma !|adicione um % com !|desenhe % com !|monte % com !|preciso de um %|quero um % aqui|adicione um % mobiliado|quero % com ! e ?",
        "añade un % aquí|agrega % por favor|construye un % aquí|haz un nuevo %|crea un % aquí|crear nuevo %|crea % con una !|añade un % con !|dibuja % con !|haz % con !|necesito un %|quiero un % aquí|agrega un % amueblado|quiero % con ! y ?",
    ],
    "decline": [
        "do not add a !|don't add a !|do not add a %|do not create a new %|how many !s|is there a !|where is the !|is the ! here|never add a !|don't build a %|how big is the %|don't move @ # ~|never shift @ # ~|move @ # ~ and make it $ wide",
        "não adicione uma !|não quero !|não coloque !|não adicione um %|não crie um %|onde está !|tem ! aqui|quantas !s|não quero um %|nunca coloque !|não arraste @ # ~|jamais mova @ # ~|mova @ # ~ e mude para $",
        "no añadas una !|no quiero !|no pongas !|no agregues un %|no crees un %|dónde está !|hay ! aquí|cuántas !s|no quiero un %|nunca pongas !|no desplaces @ # ~|jamás muevas @ # ~|mueve @ # ~ y cambia a $",
    ],
}


def dataset(split, per_class, seed=629, exclude=()):
    """Yield unique examples with a language, intent, pattern ID and model input."""
    rng = random.Random(seed + split)
    choose = rng.choice
    seen = {}
    rows = []
    for lang, intent in product(range(3), range(len(LABELS))):
        group = [
            OTHER,
            HEIGHT,
            MOVE,
            MOVE,
            MOVE,
            MOVE,
            ROOM,
            FLOOR,
            ROTATE,
            WIDTH,
            DEPTH,
            DECLINE,
            ADD_ITEM,
            CONNECT,
            OPENING,
        ][intent]
        patterns = group[lang].split("|")
        if intent in (6, 7):
            extra = ROOM_VARIANTS if intent == 6 else FLOOR_VARIANTS
            patterns[-2:-2] = extra[lang].split("|")
        if group is ROOM:
            patterns[-2:-2] = SHORT_ROOMS[lang].split("|")
        if group is DECLINE:
            patterns[-10:-10] = NEGATIVES[lang].split("|")
        held = 5 if group is DECLINE else 1
        if LABELS[intent] in EXPANSION:
            patterns[-2 * held:-2 * held] = EXPANSION[LABELS[intent]][lang].split("|")
        end = len(patterns) - 2 * held
        available = (
            range(end)
            if split == 0
            else range(end + (split - 1) * held, end + split * held)
        )
        short = SHORT.get(LABELS[intent])
        if short and split == 0:
            patterns.extend(short[lang].split("|"))
        for _ in range(per_class * 60):
            i = choose(available)
            contrast = split == 0 and short and rng.random() < 0.4
            if contrast:
                i = rng.randrange(end + 2 * held, len(patterns))
            name = choose(ITEMS[lang].split("|"))
            sel = choose(["furniture", "window", "door", "room", "none"])
            if intent == 1:
                sel = choose(["room", "window", "door", "furniture"])
            if 2 <= intent <= 5:
                sel = choose(["furniture"] * 4 + ["door", "window"])
            if intent == 8:
                sel = "furniture"
            if intent == 10:
                sel = choose(["room", "furniture"])
            if intent in (6, 7):
                sel = choose(["none"] * 4 + ["room", "furniture"])
            if contrast:
                sel = choose(["room", "none"])
            noun = {
                "door": ["the door", "a porta", "la puerta"],
                "window": ["the window", "a janela", "la ventana"],
                "room": ["the room", "o cômodo", "la habitación"],
                "furniture": ["the " + name, name, name],
                "none": ["that", "isso", "eso"],
            }[sel][lang]
            noun = choose(
                [
                    noun,
                    noun,
                    ["it", "isso", "esto"][lang],
                    ["this", "a seleção", "la selección"][lang],
                ]
            )
            direction = (
                choose(DIRECTIONS[lang][intent - 2].split("|"))
                if 2 <= intent <= 5
                else choose(
                    choose(
                        DIRECTIONS[lang][:2] if intent == 8 else DIRECTIONS[lang]
                    ).split("|")
                )
            )
            a, b = rng.sample(ROOMS[lang].split("|"), 2)
            objects = rng.sample(ITEMS[lang].split("|"), choose([2, 3, 4]))
            listing = (
                ", ".join(objects[:-1]) + [" and ", " e ", " y "][lang] + objects[-1]
            )

            def measure(n):
                if 2 <= intent <= 5 and n < 100 and rng.random() < 0.18:
                    return choose(
                        [
                            f".{n:02} m",
                            ["half a meter", "meio metro", "medio metro"][lang],
                        ]
                    )
                value, unit = (
                    (
                        str(n),
                        choose(
                            [
                                "cm",
                                "cm",
                                ["centimeters", "centímetros", "centímetros"][lang],
                            ]
                        ),
                    )
                    if rng.random() < 0.45
                    else (
                        str(n / 100),
                        choose(["m", "m", ["meters", "metros", "metros"][lang]]),
                    )
                )
                if lang and rng.random() < 0.7:
                    value = value.replace(".", ",")
                return value + choose(["", " "]) + unit

            n = rng.randint(3, 200) if 2 <= intent <= 5 else rng.randint(50, 440)
            angle = str(rng.randint(1, 359)) + choose(["", "", "", ".5"])
            if lang and rng.random() < 0.5:
                angle = angle.replace(".", ",")
            angle += choose(["°", [" degrees", " graus", " grados"][lang]])
            if group is CONNECT:
                direction, b = map(str, sorted(rng.sample(range(11), 2)))
            token = choose((LINKS if group in (CONNECT, DECLINE) else APERTURES)[lang].split("|"))
            text = (
                patterns[i]
                .replace("*", token)
                .replace(":", angle)
                .replace("!", objects[0])
                .replace("?", objects[1])
                .replace("@", noun)
                .replace("#", measure(n))
                .replace("$", measure(rng.randint(320, 610)))
                .replace("~", direction)
                .replace("%", a)
                .replace("^", b)
                .replace("&", listing)
            )
            if intent in (6, 7) and not contrast and rng.random() < 0.24:
                text += " " + choose(SUFFIXES[lang])
            if lang == 0:
                text = text.replace("a office", "an office").replace("a armchair", "an armchair")
                for word in ROOMS[0].split("|") + ITEMS[0].split("|"):
                    if word[0] not in "aeiou":
                        text = text.replace("an " + word, "a " + word)
            if lang == 1:
                for word in ["cozinha", "sala"]:
                    text = text.replace("um " + word, "uma " + word)
            if lang == 2:
                for word in ["cocina", "sala", "oficina", "habitación"]:
                    text = text.replace("un " + word, "una " + word)
            prefix = choose(
                [
                    "",
                    "",
                    "",
                    "",
                    ["please ", "por favor, ", "por favor, "][lang],
                    ["can you ", "pode ", "puedes "][lang],
                ]
            )
            text = prefix + text
            if rng.random() < (0.65 if contrast else 0.32):
                text = text[0].upper() + text[1:]
            text += choose(["", "", "", "", ".", "?", "!"])
            source = f"selection {sel}\n{text}"
            key = source.lower().rstrip("?.!")
            if text.casefold().strip("?.!") in exclude:
                continue
            if key in seen:
                if seen[key] != intent:
                    raise ValueError(source)
                continue
            seen[key] = intent
            rows.append((lang, intent, i, source))
            if len(rows) % per_class == 0:
                break
        else:
            raise ValueError((lang, intent, len(rows)))
    rng.shuffle(rows)
    return rows


def diversity(rows):
    """Measure language and class counts, plus empirical lexical and pattern diversity."""
    tokens = Counter(t for *_, s in rows for t in s.split("\n")[1].lower().split())
    total = tokens.total()
    return dict(
        rows=len(rows),
        languages=Counter(LANGS[l] for l, *_ in rows),
        labels=Counter(LABELS[i] for _, i, *_ in rows),
        patterns=len(set((l, i, p) for l, i, p, _ in rows)),
        token_entropy_bits=round(
            -sum(n / total * math.log2(n / total) for n in tokens.values()), 3
        ),
    )
