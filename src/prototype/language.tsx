import { roomNames } from "./roomNames";
import { create } from "zustand";
import { Globe2 } from "lucide-react";
import type { Locale } from "@fp/types";
const words: Record<string, [string, string]> = {
  ...roomNames,
  "Account unavailable. Showing guest projects on this device.": [
    "Conta indisponível. Estes são os projetos de visitante deste dispositivo.",
    "Cuenta no disponible. Estos son los proyectos de invitado de este dispositivo.",
  ],
  "Retry connection": ["Tentar reconectar", "Volver a conectar"],
  "Version history": ["Histórico de versões", "Historial de versiones"],
  "Restore as copy": ["Restaurar cópia", "Restaurar copia"],
  "Load more": ["Ver mais", "Ver más"],
  "Could not load version history.": [
    "Não foi possível carregar as versões.",
    "No se pudieron cargar las versiones.",
  ],
  "No synced versions yet.": [
    "Ainda não há versões sincronizadas.",
    "Aún no hay versiones sincronizadas.",
  ],
  "Sign in": ["Entrar", "Iniciar sesión"],
  "Sign in with Google": ["Entrar com o Google", "Iniciar sesión con Google"],
  "Sign out": ["Sair", "Cerrar sesión"],
  Account: ["Conta", "Cuenta"],
  "Syncing…": ["Sincronizando…", "Sincronizando…"],
  "Loading…": ["Carregando…", "Cargando…"],
  "Saving…": ["Salvando…", "Guardando…"],
  Synced: ["Sincronizado", "Sincronizado"],
  "Sync now": ["Sincronizar agora", "Sincronizar ahora"],
  "Retry sync": ["Tentar sincronizar de novo", "Reintentar sincronización"],
  "Try again": ["Tentar novamente", "Volver a intentar"],
  "Download project": ["Baixar projeto", "Descargar proyecto"],
  "Download original": ["Baixar original", "Descargar original"],
  "Back up all projects": [
    "Baixar cópia de todos os projetos",
    "Descargar copia de todos los proyectos",
  ],
  "Import project": ["Importar projeto", "Importar proyecto"],
  "Invalid project file.": [
    "Arquivo de projeto inválido.",
    "Archivo de proyecto no válido.",
  ],
  "Copy guest projects": [
    "Copiar projetos de visitante",
    "Copiar proyectos de invitado",
  ],
  "Copy selected": ["Copiar selecionados", "Copiar seleccionados"],
  "Choose which projects to copy to this account. Originals stay on this device.":
    [
      "Escolha quais projetos copiar para esta conta. Os originais ficam neste dispositivo.",
      "Elige qué proyectos copiar a esta cuenta. Los originales se quedan en este dispositivo.",
    ],
  "Sign-in failed. Try again.": [
    "Não foi possível entrar. Tente novamente.",
    "No se pudo iniciar sesión. Vuelve a intentarlo.",
  ],
  "Sign-in is unavailable. You can still work on this device.": [
    "O login está indisponível. Você pode continuar neste dispositivo.",
    "El inicio de sesión no está disponible. Puedes seguir en este dispositivo.",
  ],
  "Could not sign out. Check your connection and retry.": [
    "Não foi possível sair. Confira a conexão e tente de novo.",
    "No se pudo cerrar la sesión. Comprueba la conexión y vuelve a intentarlo.",
  ],
  "Unsaved changes. Download a backup before leaving.": [
    "Há alterações não salvas. Baixe uma cópia antes de sair.",
    "Hay cambios sin guardar. Descarga una copia antes de salir.",
  ],
  "Some drafts could not be read. The original data is preserved.": [
    "Não foi possível ler alguns rascunhos. Os dados originais foram mantidos.",
    "No se pudieron leer algunos borradores. Se conservaron los datos originales.",
  ],
  "Saved on this device. Cloud sync pending.": [
    "Salvo neste dispositivo. Sincronização pendente.",
    "Guardado en este dispositivo. Sincronización pendiente.",
  ],
  "Your session changed. Download your work before reloading.": [
    "Sua sessão mudou. Baixe seu trabalho antes de recarregar.",
    "Tu sesión cambió. Descarga tu trabajo antes de recargar.",
  ],
  "Both versions were kept. Review the conflict copy in Projects.": [
    "Mantivemos as duas versões. Confira a cópia em Projetos.",
    "Se guardaron las dos versiones. Revisa la copia en Proyectos.",
  ],
  "Another tab or device changed this project. Your next edit will save a separate copy.":
    [
      "Outra aba ou dispositivo alterou o projeto. A próxima edição será salva em uma cópia.",
      "Otra pestaña o dispositivo cambió el proyecto. Tu próxima edición se guardará en una copia.",
    ],
  Previous: ["Anterior", "Anterior"],
  Next: ["Próximo", "Siguiente"],
  Projects: ["Projetos", "Proyectos"],
  Templates: ["Modelos", "Plantillas"],
  "My projects": ["Meus projetos", "Mis proyectos"],
  "New project": ["Novo projeto", "Nuevo proyecto"],
  "All projects": ["Todos", "Todos"],
  Favorites: ["Favoritos", "Favoritos"],
  Archived: ["Arquivados", "Archivados"],
  Trash: ["Lixeira", "Papelera"],
  Search: ["Buscar", "Buscar"],
  "Search projects": ["Buscar projetos", "Buscar proyectos"],
  "Search templates": ["Buscar modelos", "Buscar plantillas"],
  "Last edited": ["Última edição", "Última edición"],
  "Largest area": ["Maior área", "Mayor área"],
  "Grid view": ["Grade", "Cuadrícula"],
  "List view": ["Lista", "Lista"],
  "Sort projects": ["Ordenar projetos", "Ordenar proyectos"],
  "Just now": ["Agora", "Ahora"],
  Yesterday: ["Ontem", "Ayer"],
  floor: ["andar", "piso"],
  floors: ["andares", "pisos"],
  Open: ["Abrir", "Abrir"],
  Use: ["Usar", "Usar"],
  Restore: ["Restaurar", "Restaurar"],
  "Remove from favorites": ["Remover dos favoritos", "Quitar de favoritos"],
  "Add to favorites": ["Adicionar aos favoritos", "Añadir a favoritos"],
  "Options for": ["Opções de", "Opciones de"],
  Rename: ["Renomear", "Renombrar"],
  Duplicate: ["Duplicar", "Duplicar"],
  "Use 3D cover": ["Usar capa 3D", "Usar portada 3D"],
  "Use plan cover": ["Usar planta como capa", "Usar plano como portada"],
  Archive: ["Arquivar", "Archivar"],
  "Move to trash": ["Mover para a lixeira", "Mover a la papelera"],
  "No matching projects": [
    "Nenhum projeto encontrado",
    "No se encontraron proyectos",
  ],
  "No favorites yet": ["Sem favoritos", "Sin favoritos"],
  "No archived projects": [
    "Sem projetos arquivados",
    "Sin proyectos archivados",
  ],
  "Trash is empty": ["A lixeira está vazia", "La papelera está vacía"],
  "No projects yet": ["Sem projetos", "Sin proyectos"],
  "View all projects": ["Ver todos os projetos", "Ver todos los proyectos"],
  "Rename project": ["Renomear projeto", "Renombrar proyecto"],
  Save: ["Salvar", "Guardar"],
  Help: ["Ajuda", "Ayuda"],
  "Guest profile": ["Perfil de visitante", "Perfil de invitado"],
  "Getting started": ["Primeiros passos", "Primeros pasos"],
  "Guest workspace": ["Área do visitante", "Espacio de invitado"],
  "Continue as guest": ["Continuar como visitante", "Continuar como invitado"],
  "Open a sample home or start a new project.": [
    "Abra uma casa de exemplo ou inicie um novo projeto.",
    "Abre una casa de ejemplo o empieza un nuevo proyecto.",
  ],
  "Drag a border to resize. Choose Door or Window and click a wall.": [
    "Arraste uma borda para redimensionar. Escolha Porta ou Janela e clique em uma parede.",
    "Arrastra un borde para cambiar el tamaño. Elige Puerta o Ventana y haz clic en una pared.",
  ],
  "Projects are saved in this browser.": [
    "Os projetos ficam salvos neste navegador.",
    "Los proyectos se guardan en este navegador.",
  ],
  "Changes will only last for this session.": [
    "As alterações só duram nesta sessão.",
    "Los cambios solo duran esta sesión.",
  ],
  "Untitled project": ["Projeto sem título", "Proyecto sin título"],
  "Back to projects": ["Voltar aos projetos", "Volver a proyectos"],
  "Project name": ["Nome do projeto", "Nombre del proyecto"],
  "Saved locally": ["Salvo localmente", "Guardado localmente"],
  Unsaved: ["Não salvo", "Sin guardar"],
  Walk: ["Passeio", "Recorrido"],
  Undo: ["Desfazer", "Deshacer"],
  Redo: ["Refazer", "Rehacer"],
  Print: ["Imprimir", "Imprimir"],
  "Print current view": ["Imprimir vista atual", "Imprimir vista actual"],
  "Ground floor": ["Térreo", "Planta baja"],
  "First floor": ["Primeiro andar", "Primer piso"],
  Floor: ["Andar", "Piso"],
  copy: ["cópia", "copia"],
  "Add floor": ["Adicionar andar", "Añadir piso"],
  "Empty floor": ["Andar vazio", "Piso vacío"],
  "Copy layout": ["Copiar planta", "Copiar plano"],
  "Duplicate floor": ["Duplicar andar", "Duplicar piso"],
  "Show floor below": ["Mostrar andar inferior", "Mostrar piso inferior"],
  "Hide floor below": ["Ocultar andar inferior", "Ocultar piso inferior"],
  Select: ["Selecionar", "Seleccionar"],
  Pan: ["Mover", "Desplazar"],
  Door: ["Porta", "Puerta"],
  Window: ["Janela", "Ventana"],
  Furniture: ["Móveis", "Muebles"],
  "Search furniture": ["Buscar móveis", "Buscar muebles"],
  "No matching furniture.": [
    "Nenhum móvel encontrado.",
    "No se encontraron muebles.",
  ],
  "Plan style": ["Estilo da planta", "Estilo del plano"],
  Furnished: ["Mobiliada", "Amueblado"],
  Technical: ["Técnica", "Técnico"],
  Presentation: ["Apresentação", "Presentación"],
  "Start your floor plan": ["Comece sua planta", "Empieza tu plano"],
  "Draw a room": ["Desenhar cômodo", "Dibujar habitación"],
  Hall: ["Hall", "Pasillo"],
  "Guest room": ["Quarto de hóspedes", "Habitación de invitados"],
  Sofa: ["Sofá", "Sofá"],
  Armchair: ["Poltrona", "Sillón"],
  "Coffee table": ["Mesa de centro", "Mesa de centro"],
  Rug: ["Tapete", "Alfombra"],
  Plant: ["Planta", "Planta"],
  Bed: ["Cama", "Cama"],
  Nightstand: ["Mesa de cabeceira", "Mesita de noche"],
  Wardrobe: ["Guarda-roupa", "Armario"],
  "Dining table": ["Mesa de jantar", "Mesa de comedor"],
  Chair: ["Cadeira", "Silla"],
  Counter: ["Bancada", "Encimera"],
  Stove: ["Fogão", "Cocina de gas"],
  Sink: ["Pia", "Fregadero"],
  Bathtub: ["Banheira", "Bañera"],
  Toilet: ["Vaso sanitário", "Inodoro"],
  "TV unit": ["Rack de TV", "Mueble de TV"],
  Desk: ["Escrivaninha", "Escritorio"],
  "Keep stairs clear of doors and furniture. Leave 30 cm on each side and 60 cm at both ends.":
    [
      "Afaste a escada de portas e móveis. Deixe 30 cm de cada lado e 60 cm nas duas extremidades.",
      "Aleja la escalera de puertas y muebles. Deja 30 cm a cada lado y 60 cm en ambos extremos.",
    ],
  "Find clear space": ["Buscar espaço livre", "Buscar espacio libre"],
  "Move stairs": ["Mover a escada", "Mover la escalera"],
  "First person": ["Primeira pessoa", "Primera persona"],
  "Translucent walls": ["Paredes translúcidas", "Paredes translúcidas"],
  Space: ["Espaço", "Espacio"],
  "Third person": ["Terceira pessoa", "Tercera persona"],
  "Drag to turn · WASD to walk · Q / E to turn": [
    "Arraste para virar · WASD para andar · Q / E para virar",
    "Arrastra para girar · WASD para caminar · Q / E para girar",
  ],
  "Drag to turn · Hold arrows to walk": [
    "Arraste para virar · Segure as setas para andar",
    "Arrastra para girar · Mantén las flechas para caminar",
  ],
  "Go inside": ["Entrar", "Entrar"],
  "Go outside": ["Sair", "Salir"],
  Building: ["Edifício", "Edificio"],
  Separated: ["Pisos separados", "Pisos separados"],
  "Current floor": ["Andar atual", "Piso actual"],
  "Fit building": ["Enquadrar edifício", "Encuadrar edificio"],
  Forward: ["Avançar", "Avanzar"],
  Backward: ["Recuar", "Retroceder"],
  Left: ["Esquerda", "Izquierda"],
  Right: ["Direita", "Derecha"],
  Elevator: ["Elevador", "Ascensor"],
  "Elevator stops": ["Paradas do elevador", "Paradas del ascensor"],
  "Connected floors": ["Andares conectados", "Pisos conectados"],
  "Add another floor to connect.": [
    "Adicione outro andar para conectar.",
    "Añade otro piso para conectar.",
  ],
  "No clear space across these floors.": [
    "Não há espaço livre alinhado entre os andares.",
    "No hay espacio libre alineado entre los pisos.",
  ],
  "There is not enough free space for that furniture.": [
    "Não há espaço livre para esses móveis.",
    "No hay espacio libre para esos muebles.",
  ],
  "That would cross a wall or another item. Choose a smaller change.": [
    "Isso atravessaria uma parede ou outro objeto. Tente uma mudança menor.",
    "Eso atravesaría una pared u otro objeto. Prueba un cambio menor.",
  ],
  "L-shaped stairs need at least 2 m in each direction.": [
    "A escada em L precisa de pelo menos 2 m em cada direção.",
    "La escalera en L necesita al menos 2 m en cada dirección.",
  ],
  "L-shaped stairs": ["Escada em L", "Escalera en L"],
  "Turn on ascent": ["Curva na subida", "Giro al subir"],
  Stairs: ["Escada", "Escalera"],
  Name: ["Nome", "Nombre"],
  Width: ["Largura", "Ancho"],
  Height: ["Altura", "Altura"],
  "The opening must fit below the ceiling.": [
    "A abertura deve ficar abaixo do teto.",
    "La abertura debe quedar por debajo del techo.",
  ],
  "Move along the wall and leave space for other openings.": [
    "Mova ao longo da parede e deixe espaço para outras aberturas.",
    "Mueve a lo largo de la pared y deja espacio para otras aberturas.",
  ],
  Depth: ["Profundidade", "Fondo"],
  Area: ["Área", "Área"],
  Finish: ["Acabamento", "Acabado"],
  Rotate: ["Girar", "Girar"],
  Delete: ["Excluir", "Eliminar"],
  "Delete selection": ["Excluir seleção", "Eliminar selección"],
  "Flip swing": ["Inverter abertura", "Invertir apertura"],
  Close: ["Fechar", "Cerrar"],
  Apply: ["Aplicar", "Aplicar"],
  Cancel: ["Cancelar", "Cancelar"],
  "Move shared wall": ["Mover parede comum", "Mover pared común"],
  "Adjust manually": ["Ajustar manualmente", "Ajustar manualmente"],
  "Fit plan": ["Enquadrar planta", "Ajustar plano"],
  "Zoom in": ["Ampliar", "Acercar"],
  "Zoom out": ["Reduzir", "Alejar"],
  "Drag to draw a room": [
    "Arraste para desenhar um cômodo",
    "Arrastra para dibujar una habitación",
  ],
  "Click a wall to place a door": [
    "Clique na parede para inserir uma porta",
    "Haz clic en una pared para colocar una puerta",
  ],
  "Click a wall to place a window": [
    "Clique na parede para inserir uma janela",
    "Haz clic en una pared para colocar una ventana",
  ],
  "Choose a wall with enough free space.": [
    "Escolha uma parede com espaço livre.",
    "Elige una pared con espacio libre.",
  ],
  "Drag a room at least 80 cm wide and deep.": [
    "Desenhe um cômodo com pelo menos 80 cm de cada lado.",
    "Dibuja una habitación con al menos 80 cm por lado.",
  ],
  "That room overlaps another. Start at a shared edge.": [
    "Os cômodos se sobrepõem. Comece pela parede comum.",
    "Las habitaciones se superponen. Empieza en el borde común.",
  ],
  "Enter a size between 1 cm and 100 m.": [
    "Use uma medida entre 1 cm e 100 m.",
    "Usa una medida entre 1 cm y 100 m.",
  ],
  "That size cannot fit on this wall.": [
    "Essa medida não cabe na parede.",
    "Esa medida no cabe en la pared.",
  ],
  "Rooms need at least 80 cm on each side and cannot overlap.": [
    "Cada lado precisa de 80 cm ou mais. Evite sobrepor cômodos.",
    "Cada lado necesita al menos 80 cm. Evita superponer habitaciones.",
  ],
  "Move the affected opening first.": [
    "Mova primeiro a porta ou janela afetada.",
    "Mueve primero la puerta o ventana afectada.",
  ],
  "Choose the room you want to adjust, then edit its width or depth.": [
    "Selecione o cômodo e ajuste a largura ou a profundidade.",
    "Selecciona la habitación y ajusta el ancho o el fondo.",
  ],
  "Describe a change": ["Descreva uma alteração", "Describe un cambio"],
  "Preview change": ["Pré-visualizar alteração", "Vista previa"],
  "Make this 1 m wide": [
    "Reduzir a largura para 1 m",
    "Cambiar el ancho a 1 m",
  ],
  "Move it 30 cm left": [
    "Mover 30 cm para a esquerda",
    "Mover 30 cm a la izquierda",
  ],
  "Loading model…": ["Carregando modelo…", "Cargando modelo…"],
  "Running locally…": [
    "Processando no dispositivo…",
    "Procesando en el dispositivo…",
  ],
  "Model unavailable. Try again.": [
    "Modelo indisponível. Tente novamente.",
    "Modelo no disponible. Inténtalo de nuevo.",
  ],
  "Try a shorter request.": [
    "Tente um pedido mais curto.",
    "Prueba una solicitud más corta.",
  ],
  "Select the window first.": [
    "Selecione a janela primeiro.",
    "Selecciona la ventana primero.",
  ],
  "Select the door first.": [
    "Selecione a porta primeiro.",
    "Selecciona la puerta primero.",
  ],
  "Select the item you want to change.": [
    "Selecione o item que você quer alterar.",
    "Selecciona el elemento que quieres cambiar.",
  ],
  "Check the room sizes and use items from Furniture.": [
    "Confira as medidas dos cômodos e use os itens de Móveis.",
    "Revisa las medidas de las habitaciones y usa los artículos de Muebles.",
  ],
  "Try another request.": ["Tente outro pedido.", "Prueba otra solicitud."],
  "Model output": ["Resposta do modelo", "Respuesta del modelo"],
  "Local rule": ["Regra local", "Regla local"],
  Resize: ["Redimensionar", "Cambiar tamaño"],
  Move: ["Mover", "Mover"],
  Add: ["Adicionar", "Añadir"],
  "On-device model": ["Modelo local", "Modelo local"],
  "Loading 3D…": ["Carregando 3D…", "Cargando 3D…"],
  "WebGL is unavailable on this device. Switch to 2D.": [
    "WebGL indisponível. Mude para 2D.",
    "WebGL no disponible. Cambia a 2D.",
  ],
  "Drag to look around · WASD or arrow keys to move": [
    "Arraste para olhar · WASD ou setas para andar",
    "Arrastra para mirar · WASD o flechas para moverte",
  ],
  "Drag to orbit · Scroll to zoom": [
    "Arraste para girar · Role para ampliar",
    "Arrastra para girar · Desplázate para acercar",
  ],
};
function initial(): Locale {
  try {
    const l = localStorage.getItem("forma.language");
    if (l === "pt-BR" || l === "es") return l;
  } catch {
    /* Storage can be disabled. */
  }
  return "en";
}
const language = create<Locale>(() => initial());
document.documentElement.lang = language.getState();
/** Format the current UI language without changing saved names or the model input. */
export function useLanguage() {
  const locale = language();
  const t = (key: string) =>
    locale === "en" ? key : (words[key]?.[locale === "pt-BR" ? 0 : 1] ?? key);
  function label(name: string): string {
    if (name.endsWith(" copy"))
      return label(name.slice(0, -5)) + " " + t("copy");
    if (/^(Room|Floor) \d+$/.test(name))
      return name.replace(/^(Room|Floor)/, (s) => t(s));
    return Object.hasOwn(words, name) ? t(name) : name;
  }
  const number = (n: number) =>
    n.toLocaleString(locale, { maximumFractionDigits: 2, useGrouping: false });
  // A project called "Kitchen" is a user title, even if it matches a catalog key.
  function projectLabel(name: string): string {
    if (name.endsWith(" copy"))
      return projectLabel(name.slice(0, -5)) + " " + t("copy");
    return name === "Untitled project" ? t(name) : name;
  }
  return { locale, t, label, number, projectLabel };
}
/** Persistent language picker for the gallery and the drawing workspace. */
export function Language() {
  const locale = language();
  return (
    <label className="language">
      <Globe2 size={16} />
      {locale.split("-")[0].toUpperCase()}
      <select
        aria-label="Language"
        value={locale}
        onChange={(e) => {
          const value = e.target.value;
          if (value !== "en" && value !== "pt-BR" && value !== "es") return;
          document.documentElement.lang = value;
          language.setState(value);
          try {
            localStorage.setItem("forma.language", value);
          } catch {
            /* Use session state. */
          }
        }}
      >
        <option value="en">English</option>
        <option value="pt-BR">Português (Brasil)</option>
        <option value="es">Español</option>
      </select>
    </label>
  );
}
