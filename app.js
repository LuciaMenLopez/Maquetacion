// =====================================================
// ESTADO GLOBAL
// =====================================================

const svg = document.getElementById("plano");

let verticeActivo = 0;

let vertices = [
    {
        id: 0,
        x: 0,
        y: 0
    }
];

let segmentos = [];

let areas = [];
let recintoSeleccionado = null;
const recintosExpandidos = new Set();

let modoCerrar = false;

let mostrarVertices = true;

let historial = [];

let rehacer = [];

let zonaTechoEnEdicion = null;
let mensajeZonaTecho = "";
let coberturaPintura = 10;
let capasPintura = 2;
let transformacionPlano = null;
let zoomPlano = 1;
let desplazamientoPlano = { x: 0, y: 0 };
let arrastrePlano = null;
let ignorarClickTrasArrastre = false;
let ultimoClicRecinto = null;
let recintoEnfocado = null;
let vistaCompletaAnterior = null;
let segmentoSeleccionado = null;
let tipoAberturaBorrador = null;
let elementosPlano = [];
let elementoPlanoSeleccionado = null;
let previsualizacionDimension = null;
let paredResaltada = null;
let siguienteIdElemento = 1;
let seccionTrabajo = "dibujar";
let suppressAberturaClickHasta = 0;
let preservarAreasImportadas = false;
let firmaGeometriaPlano = null;
let elementosDecoracion = [];
let siguienteIdDecoracion = 1;
let arrastreDecoracion = null;
let decoracionSeleccionada = null;
let elementoPlanoResaltado = null;
let plantillasDecoracionPersonalizadas = [];
let decoracionLibrePuntos = [];
let decoracionLibreDireccion = "R";

const FORMATO_PLANO = "plano-interior";
const VERSION_PLANO = 2;

function seleccionarSeccionTrabajo(seccion){

    if(zonaTechoEnEdicion && seccion !== "recintos"){
        alert("Termina o cancela la edición de la zona de techo antes de cambiar de sección.");
        return;
    }
    seccionTrabajo = seccion;
    decoracionSeleccionada = null;
    const panel = document.querySelector(".panel");
    document.querySelector(".container").dataset.workspace = seccion;
    panel.dataset.workspace = seccion;
    document.querySelectorAll(".workspace-tab").forEach(boton => {
        const activa = boton.dataset.workspace === seccion;
        boton.classList.toggle("active", activa);
        boton.setAttribute("aria-pressed", String(activa));
    });
    configurarCapasPorSeccion(seccion);
    if(seccion === "recintos" || seccion === "pintura")
        document.querySelector('[data-section="rooms"]').open = true;
    if(seccion === "pintura"){
        if(!recintoSeleccionado)
            recintoSeleccionado = [...recintosExpandidos].pop() || null;
    }
    if(seccion === "plano"){
        volverVistaCompleta();
        ajustarPlanoCompleto();
    }else{
        dibujar();
    }
}

function configurarCapasPorSeccion(seccion){
    const presets = {
        dibujar: ["cotas", "vertices", "superficies", "aberturas"],
        recintos: ["vertices", "aberturas", "techos", "instalaciones"],
        pintura: ["paredes", "aberturas", "superficies", "techos"],
        decoracion: ["aberturas", "techos", "instalaciones"]
    };
    if(!presets[seccion])
        return;
    const visibles = new Set(presets[seccion]);
    document.querySelectorAll("[data-plan-layer]").forEach(control => {
        control.checked = visibles.has(control.dataset.planLayer);
    });
    mostrarVertices = document.querySelector('[data-plan-layer="vertices"]').checked;
    document.querySelector(".section-visibility").open = true;
    dibujar();
}

function capaVisible(capa){

    if(zonaTechoEnEdicion && (capa === "vertices" || capa === "techos"))
        return true;
    const control = document.querySelector(`[data-plan-layer="${capa}"]`);
    if(!control)
        throw new Error(`Capa del plano desconocida: ${capa}`);
    return control.checked;
}


// =====================================================
// HISTORIAL
// =====================================================

function guardarEstado() {

    historial.push(
        serializarEstado()
    );

    rehacer = [];
}

function serializarEstado(){

    return JSON.stringify({
        vertices,
        segmentos,
        areas,
        verticeActivo,
        coberturaPintura,
        capasPintura,
        elementosPlano,
        elementosDecoracion
    });
}

function restaurarEstado(estado){

    vertices = estado.vertices;
    segmentos = estado.segmentos;
    areas = estado.areas;
    verticeActivo = estado.verticeActivo;
    coberturaPintura = Number.isFinite(estado.coberturaPintura)
        ? estado.coberturaPintura
        : 10;
    capasPintura = Number.isInteger(estado.capasPintura)
        ? estado.capasPintura
        : 2;
    elementosPlano = Array.isArray(estado.elementosPlano)
        ? estado.elementosPlano
        : [];
    elementosDecoracion = Array.isArray(estado.elementosDecoracion)
        ? estado.elementosDecoracion
        : [];
    siguienteIdDecoracion = elementosDecoracion.reduce(
        (siguiente, elemento) => Number.isInteger(elemento.id)
            ? Math.max(siguiente, elemento.id + 1)
            : siguiente,
        1
    );
    siguienteIdElemento = elementosPlano.reduce(
        (siguiente, elemento) =>
            Number.isInteger(elemento.id)
                ? Math.max(siguiente, elemento.id + 1)
                : siguiente,
        1
    );
    elementoPlanoSeleccionado = null;
    previsualizacionDimension = null;

    actualizarIndicadorZoom();
    actualizar();
}

function deshacer(){

    if(historial.length === 0)
        return;

    rehacer.push(serializarEstado());

    restaurarEstado(
        JSON.parse(historial.pop())
    );
}

function rehacerAccion(){

    if(rehacer.length === 0)
        return;

    historial.push(serializarEstado());

    restaurarEstado(
        JSON.parse(rehacer.pop())
    );
}

function calcularLongitudMuros(){

    return segmentos.reduce(
        (total,s) => total + s.len,
        0
    );
}

function calcularAreaTotal(){

    return areas.reduce(
        (total,a) => total + a.area,
        0
    );
}

function actualizarAberturas(){

    const aberturas = segmentos
        .map((segmento, indice) => ({ segmento, indice }))
        .filter(item => item.segmento.apertura);
    const puertas = aberturas.filter(item =>
        item.segmento.apertura.tipo === "puerta"
    ).length;
    const ventanas = aberturas.reduce((total, item) =>
        total + (item.segmento.apertura.tipo === "ventana"
            ? item.segmento.apertura.cantidad
            : 0), 0);

    document.getElementById("resumenAberturas").textContent =
        `${puertas} ${puertas === 1 ? "puerta" : "puertas"} · ${ventanas} ${ventanas === 1 ? "ventana" : "ventanas"}`;

    const seleccionado = Number.isInteger(segmentoSeleccionado) &&
        segmentos[segmentoSeleccionado]
        ? segmentos[segmentoSeleccionado]
        : null;
    const resumenSeleccion = document.getElementById("segmentoSeleccionado");
    const editor = document.getElementById("editorAbertura");

    if(!seleccionado){
        resumenSeleccion.textContent =
            "Selecciona un tramo del plano o de la lista para empezar.";
        editor.innerHTML = "";
    }else{
        const apertura = tipoAberturaBorrador === "pared"
            ? null
            : tipoAberturaBorrador
            ? seleccionado.apertura &&
                seleccionado.apertura.tipo === tipoAberturaBorrador
                ? seleccionado.apertura
                : crearAberturaPorDefecto(tipoAberturaBorrador)
            : seleccionado.apertura;
        const pendiente = !seleccionado.apertura ||
            seleccionado.apertura.tipo !== tipoAberturaBorrador;
        resumenSeleccion.innerHTML = `
            <strong>Tramo ${segmentoSeleccionado + 1}</strong>
            <span>${seleccionado.len.toFixed(2)} m · V${seleccionado.desde + 1} (ID ${seleccionado.desde}) → V${seleccionado.hasta + 1} (ID ${seleccionado.hasta})</span>
            ${seleccionado.apertura
                ? `<span class="opening-tag ${seleccionado.apertura.tipo}">${seleccionado.apertura.tipo === "puerta" ? "Puerta" : "Ventana"}</span>`
                : ""}
            <button type="button" class="clear-segment-selection"
                id="deseleccionarSegmento"
                aria-label="Deseleccionar tramo ${segmentoSeleccionado + 1}">
                Quitar selección
            </button>
        `;
        editor.innerHTML = apertura
            ? renderEditorAbertura(seleccionado, apertura, pendiente)
            : `
                <label class="field-label" for="tipoAbertura">Tipo de tramo</label>
                <select id="tipoAbertura">
                    <option value="" ${!seleccionado.apertura && !tipoAberturaBorrador ? "selected" : ""}>Selecciona el tipo</option>
                    <option value="pared" ${tipoAberturaBorrador === "pared" ? "selected" : ""}>Pared (sin abertura)</option>
                    <option value="puerta">Puerta</option>
                    <option value="ventana">Ventana</option>
                </select>
                <button type="button" class="btn-principal" id="guardarAbertura"
                    ${seleccionado.apertura ? "" : "disabled"}>
                    ${seleccionado.apertura ? "Marcar como pared" : "Marcar tramo"}
                </button>
            `;
    }

    actualizarEditorDimension(seleccionado);
    actualizarMedidasMarco();
}

function actualizarMedidasMarco(){

    const texto = document.getElementById("medidasMarco");
    if(!texto)
        return;
    const campo = document.getElementById("marcoPuerta");
    const altura = Number(document.getElementById("alturaAbertura").value);
    const marco = Number(campo.value);
    const segmento = segmentos[segmentoSeleccionado];
    if(!segmento || campo.value.trim() === "" || !Number.isFinite(marco) ||
        marco < 0 || !Number.isFinite(altura) || marco >= altura ||
        2 * marco >= segmento.len){
        texto.textContent = "El marco debe dejar un ancho y una altura libres positivos.";
        return;
    }
    texto.textContent = `Medidas libres interiores: ${(segmento.len - 2 * marco).toFixed(2)} × ${(altura - marco).toFixed(2)} m. El marco superior no se ve en planta.`;
}

function actualizarEditorDimension(segmento){

    const contenedor = document.getElementById("editorDimensiones");
    if(!segmento){
        contenedor.innerHTML = "";
        return;
    }

    const preview = previsualizacionDimension &&
        previsualizacionDimension.segmentoIndice === segmentoSeleccionado
        ? previsualizacionDimension
        : null;
    const resumenPreview = preview
        ? `<p class="dimension-preview-status" role="status">
            Se moverán ${preview.verticesMovidos.length} vértices; V${preview.verticeId + 1}
            (ID ${preview.verticeId}) quedará en
            (${preview.nuevaPosicion.x.toFixed(3)}, ${preview.nuevaPosicion.y.toFixed(3)}) m.
            Vértices afectados: ${preview.verticesMovidos.map(id =>
                `V${id + 1} (ID ${id})`
            ).join(", ")}.
            Tramos: ${preview.segmentosAfectados.map(tramo =>
                `${tramo.indice + 1} (ID ${segmentos[tramo.indice].desde}–${segmentos[tramo.indice].hasta}: ${tramo.longitud.toFixed(2)} m)`
            ).join(", ")}.
            Áreas: ${preview.areas.map(area => {
                const anterior = areas.find(item => item.id === area.id);
                const nombre = anterior
                    ? `Recinto ${areas.indexOf(anterior) + 1}`
                    : "Recinto";
                return `${nombre} ${anterior ? anterior.area.toFixed(2) : "—"} → ${area.area.toFixed(2)} m²`;
            }).join("; ") || "sin recintos cerrados"}.
        </p>`
        : "";

    contenedor.innerHTML = `
        <section class="dimension-editor">
            <h3>Dimensión del tramo</h3>
            <p>Elige el extremo que se desplaza. La vista previa muestra los muros
                y vértices afectados antes de aplicar el cambio. Las instalaciones
                mantienen su posición proporcional en el tramo.</p>
            <label class="field-label" for="extremoDimension">Extremo que se mueve</label>
            <select id="extremoDimension">
                <option value="hasta" ${!preview || preview.extremo === "hasta" ? "selected" : ""}>Final: V${segmento.hasta + 1} (ID ${segmento.hasta})</option>
                <option value="desde" ${preview && preview.extremo === "desde" ? "selected" : ""}>Inicio: V${segmento.desde + 1} (ID ${segmento.desde})</option>
            </select>
            <label class="field-label" for="longitudTramoSeleccionado">
                Nueva longitud <span>metros</span>
            </label>
            <input type="number" id="longitudTramoSeleccionado"
                min="0.01" step="0.01"
                value="${preview ? preview.longitud : segmento.len.toFixed(2)}">
            ${resumenPreview}
            <div class="dimension-actions">
                <button type="button" class="btn-secundario" id="previsualizarDimension">
                    Previsualizar
                </button>
                ${preview ? `
                    <button type="button" class="btn-principal" id="aplicarDimension">
                        Aplicar cambio
                    </button>
                    <button type="button" class="btn-secundario" id="cancelarDimension">
                        Cancelar
                    </button>
                ` : ""}
            </div>
        </section>
    `;
}

function crearAberturaPorDefecto(tipo){

    return tipo === "puerta"
        ? {
            tipo,
            modelo: "simple",
            altura: 2.1,
            marco: 0.05,
            bisagra: "izquierda",
            sentido: "dentro"
        }
        : {
            tipo: "ventana",
            altura: 1.2,
            cantidad: 1
        };
}

function renderEditorAbertura(segmento, apertura, pendiente){

    const puerta = apertura.tipo === "puerta";
    return `
        <label class="field-label" for="tipoAbertura">Tipo de tramo</label>
        <select id="tipoAbertura">
            <option value="pared">Pared (sin abertura)</option>
            <option value="puerta" ${puerta ? "selected" : ""}>Puerta</option>
            <option value="ventana" ${!puerta ? "selected" : ""}>Ventana</option>
        </select>
        <label class="field-label" for="alturaAbertura">
            Altura exterior del hueco <span>metros</span>
        </label>
        <input type="number" id="alturaAbertura" min="0.1" step="0.01"
            value="${apertura.altura}" placeholder="${puerta ? "2.10" : "1.20"}">
        ${
            puerta
                ? `
                    <label class="field-label" for="marcoPuerta">Anchura del marco <span>metros</span></label>
                    <input type="number" id="marcoPuerta" min="0" step="0.01"
                        value="${apertura.marco === undefined ? 0 : apertura.marco}">
                    <p class="frame-measurements" id="medidasMarco"></p>
                    <label class="field-label" for="modeloPuerta">Modelo de puerta</label>
                    <select id="modeloPuerta">
                        <option value="exterior" ${apertura.modelo === "exterior" ? "selected" : ""}>Puerta exterior</option>
                        <option value="simple" ${apertura.modelo === "simple" ? "selected" : ""}>Puerta simple</option>
                        <option value="doble" ${apertura.modelo === "doble" ? "selected" : ""}>Puerta doble</option>
                        <option value="arco" ${apertura.modelo === "arco" ? "selected" : ""}>Arco</option>
                    </select>
                    <div class="opening-fields-row">
                        <div>
                            <label class="field-label" for="bisagraPuerta">Bisagra</label>
                            <select id="bisagraPuerta">
                                <option value="izquierda" ${apertura.bisagra === "izquierda" ? "selected" : ""}>Izquierda</option>
                                <option value="derecha" ${apertura.bisagra === "derecha" ? "selected" : ""}>Derecha</option>
                            </select>
                        </div>
                        <div>
                            <label class="field-label" for="sentidoPuerta">Abre hacia</label>
                            <select id="sentidoPuerta">
                                <option value="dentro" ${apertura.sentido === "dentro" ? "selected" : ""}>Dentro</option>
                                <option value="fuera" ${apertura.sentido === "fuera" ? "selected" : ""}>Fuera</option>
                            </select>
                        </div>
                    </details>
                `
                : `
                    <label class="field-label" for="cantidadVentanas">Cantidad de ventanas</label>
                    <input type="number" id="cantidadVentanas" min="1" step="1"
                        value="${apertura.cantidad}">
                `
        }
        <button type="button" class="btn-principal" id="guardarAbertura">
            ${pendiente ? "Marcar tramo" : "Guardar cambios"}
        </button>
        ${pendiente ? "" : `
            <button type="button" class="btn-secundario" id="quitarAbertura">
                Marcar como pared
            </button>
        `}
    `;
}

function etiquetaElementoPlano(tipo){

    return {
        radiador: "Radiador",
        agua: "Toma de agua",
        desague: "Desagüe",
        enchufe: "Enchufe",
        interruptor: "Interruptor",
        otro: "Otro"
    }[tipo] || "Elemento";
}

function abreviaturaElementoPlano(tipo){

    return {
        radiador: "R",
        agua: "A",
        desague: "D",
        enchufe: "E",
        interruptor: "I",
        otro: "•"
    }[tipo] || "•";
}

function colorElementoPlano(tipo){

    return {
        radiador: "#dc2626",
        agua: "#0284c7",
        desague: "#7c3aed",
        enchufe: "#d97706",
        interruptor: "#059669",
        otro: "#475569"
    }[tipo] || "#475569";
}

function solapamientoEnArista(a, b, inicio, fin){

    const longitud = distanciaPuntos(a, b);
    if(longitud <= 1e-10 || !segmentosSobreMismaRecta(a, b, inicio, fin))
        return null;
    const proyectar = punto =>
        ((punto.x - a.x) * (b.x - a.x) +
            (punto.y - a.y) * (b.y - a.y)) / longitud;
    const desde = Math.max(0, Math.min(proyectar(inicio), proyectar(fin)));
    const hasta = Math.min(longitud, Math.max(proyectar(inicio), proyectar(fin)));
    return hasta - desde > 1e-8 ? { desde, hasta } : null;
}

function tramoEnBordeRecinto(segmento, recinto){

    const inicio = vertices[segmento.desde];
    const fin = vertices[segmento.hasta];
    if(!inicio || !fin)
        return false;

    const longitud = distanciaPuntos(inicio, fin);
    if(longitud <= 1e-10)
        return false;
    const intervalos = [];
    for(let i = 0; i < recinto.vertices.length; i++){
        const a = vertices[recinto.vertices[i]];
        const b = vertices[recinto.vertices[(i + 1) % recinto.vertices.length]];
        if(!segmentosSobreMismaRecta(inicio, fin, a, b))
            continue;

        const proyectar = punto =>
            ((punto.x - inicio.x) * (fin.x - inicio.x) +
                (punto.y - inicio.y) * (fin.y - inicio.y)) / longitud;
        const desde = Math.max(0, Math.min(proyectar(a), proyectar(b)));
        const hasta = Math.min(longitud, Math.max(proyectar(a), proyectar(b)));
        if(hasta - desde > 1e-8)
            intervalos.push({ desde, hasta });
    }

    intervalos.sort((a, b) => a.desde - b.desde);
    let cubiertoHasta = 0;
    for(const intervalo of intervalos){
        if(intervalo.desde > cubiertoHasta + 1e-7)
            return false;
        cubiertoHasta = Math.max(cubiertoHasta, intervalo.hasta);
        if(cubiertoHasta >= longitud - 1e-7)
            return true;
    }

    return false;
}

function direccionInteriorTramo(segmento, recinto){

    const inicio = vertices[segmento.desde];
    const fin = vertices[segmento.hasta];
    const medio = {
        x: (inicio.x + fin.x) / 2,
        y: (inicio.y + fin.y) / 2
    };
    const puntos = puntosDelRecinto(recinto);
    const interior = puntoInteriorEnArista(puntos, inicio, fin);
    if(interior){
        const dx = interior.x - medio.x;
        const dy = interior.y - medio.y;
        const longitud = Math.hypot(dx, dy) || 1;
        return { x: dx / longitud, y: dy / longitud };
    }

    return ladoInteriorSegmento(segmento);
}

function actualizarElementosPlano(){

    const formulario = document.getElementById("editorElementoPlano");
    actualizarListaElementosPlano();
    const segmento = Number.isInteger(segmentoSeleccionado)
        ? segmentos[segmentoSeleccionado]
        : null;
    const edicion = elementosPlano.find(
        elemento => elemento.id === elementoPlanoSeleccionado
    );

    if(!segmento){
        formulario.innerHTML =
            '<p class="empty-state">Selecciona un tramo para añadir un elemento.</p>';
    }else{
        const recintosPosibles = areas.filter(area =>
            tramoEnBordeRecinto(segmento, area)
        );
        const recintoSeleccionadoPorDefecto = edicion
            ? edicion.roomId
            : recintosPosibles.some(area => area.id === recintoSeleccionado)
                ? recintoSeleccionado
                : recintosPosibles.length === 1
                    ? recintosPosibles[0].id
                    : "";
        const opcionesRecinto = recintosPosibles.length
            ? `<option value="" ${!recintoSeleccionadoPorDefecto ? "selected" : ""}>
                    Sin recinto asignado
                </option>` + recintosPosibles.map(area => `
                <option value="${area.id}"
                    ${area.id === recintoSeleccionadoPorDefecto ? "selected" : ""}>
                    Recinto ${areas.indexOf(area) + 1} · ${area.area.toFixed(2)} m²
                </option>
            `).join("")
            : '<option value="" selected>Sin recinto cerrado</option>';
        const distanciaInicial = edicion
            ? edicion.posicion * segmento.len
            : segmento.len / 2;
        const distanciaMostrada = Number(distanciaInicial.toPrecision(12));

        formulario.innerHTML = `
            <p class="installation-selection">
                ${edicion ? `Editando ${etiquetaElementoPlano(edicion.tipo)} · ` : ""}Tramo ${segmentoSeleccionado + 1} · ${segmento.len.toFixed(2)} m
            </p>
            ${recintosPosibles.length > 1 || (edicion && !edicion.roomId && recintosPosibles.length) ? `
                <label class="field-label" for="recintoElementoPlano">Recinto</label>
                <select id="recintoElementoPlano">${opcionesRecinto}</select>
            ` : `
                <input type="hidden" id="recintoElementoPlano"
                    value="${recintoSeleccionadoPorDefecto || ""}">
            `}
            <fieldset class="installation-types">
                <legend class="field-label">Elemento</legend>
                <div class="installation-type-options">
                ${[
                    ["radiador", "Radiador"],
                    ["agua", "Toma de agua"],
                    ["desague", "Desagüe"],
                    ["enchufe", "Enchufe"],
                    ["interruptor", "Interruptor"],
                    ["otro", "Otro"]
                ].map(([tipo, etiqueta]) => `
                    <label class="installation-type">
                        <input type="radio" name="tipoElementoPlano" value="${tipo}"
                            ${edicion ? (edicion.tipo === tipo ? "checked" : "") : (tipo === "radiador" ? "checked" : "")}>
                        <span style="--installation-color:${colorElementoPlano(tipo)}">
                            <i class="installation-type-dot" aria-hidden="true"></i>${etiqueta}
                        </span>
                    </label>
                `).join("")}
                </div>
            </fieldset>
            <div class="installation-fields-row">
                <div>
                    <label class="field-label" for="posicionElementoPlano">
                        Distancia <span>metros</span>
                    </label>
                    <input type="number" id="posicionElementoPlano"
                        min="0" max="${Number(segmento.len.toPrecision(12))}" step="any"
                        value="${distanciaMostrada}"
                        data-distancia-original="${distanciaMostrada}">
                </div>
                <div>
                    <label class="field-label" for="alturaElementoPlano">
                        Altura <span>metros, opcional</span>
                    </label>
                    <input type="number" id="alturaElementoPlano"
                        min="0" step="0.01"
                        value="${edicion && Number.isFinite(edicion.altura) ? edicion.altura : ""}">
                </div>
                <div>
                    <label class="field-label" for="cantidadElementoPlano">Cantidad</label>
                    <input type="number" id="cantidadElementoPlano"
                        min="1" step="1" value="${edicion ? edicion.cantidad : 1}">
                </div>
            </div>
            <p class="installation-position-help">
                Desde el inicio V${segmento.desde + 1} hacia el final V${segmento.hasta + 1}
                del tramo ${segmentoSeleccionado + 1} (${segmento.len.toFixed(2)} m).
                Inicio: X ${vertices[segmento.desde].x.toFixed(2)} m,
                Y ${vertices[segmento.desde].y.toFixed(2)} m.
            </p>
            <label class="field-label" for="notaElementoPlano">Nota <span>opcional</span></label>
            <input type="text" id="notaElementoPlano" maxlength="160"
                value="${edicion ? escaparHTML(edicion.nota || "") : ""}"
                placeholder="Ej.: doble enchufe junto a la puerta">
            <div class="dimension-actions">
                <button type="button" class="btn-principal" id="guardarElementoPlano">
                    ${edicion ? "Guardar elemento" : "Añadir elemento"}
                </button>
                ${edicion ? `
                    <button type="button" class="btn-secundario" id="cancelarEdicionElemento">
                        Cancelar
                    </button>
                ` : ""}
            </div>
        `;
    }
}

function actualizarListaElementosPlano(){
    const lista = document.getElementById("listaElementosPlano");
    const resumen = document.getElementById("resumenInstalaciones");
    const visibles = elementosPlano;
    resumen.textContent =
        `${visibles.length} ${visibles.length === 1 ? "elemento" : "elementos"}`;
    lista.innerHTML = "";
}

function escaparHTML(valor){

    return String(valor).replace(/[&<>"']/g, caracter => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[caracter]);
}

function guardarElementoPlano(){

    if(!Number.isInteger(segmentoSeleccionado) ||
        !segmentos[segmentoSeleccionado]){
        alert("Selecciona primero un tramo del plano.");
        return;
    }

    const tipoSeleccionado = document.querySelector('input[name="tipoElementoPlano"]:checked');
    const tipo = tipoSeleccionado ? tipoSeleccionado.value : "";
    const campoPosicion = document.getElementById("posicionElementoPlano");
    const posicionTexto = campoPosicion.value;
    const distancia = Number(posicionTexto);
    const alturaTexto = document.getElementById("alturaElementoPlano").value;
    const altura = alturaTexto === "" ? null : Number(alturaTexto);
    const cantidad = Number(
        document.getElementById("cantidadElementoPlano").value
    );
    const nota = document.getElementById("notaElementoPlano").value.trim();
    const roomId = document.getElementById("recintoElementoPlano").value || null;

    const segmento = segmentos[segmentoSeleccionado];
    const edicion = elementosPlano.find(elemento => elemento.id === elementoPlanoSeleccionado);
    const tolerancia = 1e-10 * Math.max(1, segmento.len);
    if(
        !["radiador", "agua", "desague", "enchufe", "interruptor", "otro"].includes(tipo) ||
        posicionTexto === "" ||
        !Number.isFinite(distancia) ||
        distancia < 0 ||
        distancia > segmento.len + tolerancia ||
        (altura !== null && (!Number.isFinite(altura) || altura < 0)) ||
        !Number.isInteger(cantidad) ||
        cantidad < 1
    ){
        alert(`Elige un elemento e introduce una distancia entre 0 y ${segmento.len.toFixed(2)} m. Revisa también la altura y la cantidad.`);
        return;
    }

    const nuevoElemento = {
        id: elementoPlanoSeleccionado || siguienteIdElemento++,
        tipo,
        desde: segmento.desde,
        hasta: segmento.hasta,
        posicion: edicion && distancia === Number(campoPosicion.dataset.distanciaOriginal)
            ? edicion.posicion
            : Math.min(distancia / segmento.len, 1),
        altura,
        cantidad,
        nota,
        roomId
    };

    guardarEstado();
    if(elementoPlanoSeleccionado){
        elementosPlano = elementosPlano.map(elemento =>
            elemento.id === elementoPlanoSeleccionado
                ? nuevoElemento
                : elemento
        );
    }else{
        elementosPlano.push(nuevoElemento);
    }
    elementoPlanoSeleccionado = null;
    actualizar();
}

function editarElementoPlano(id){

    const elemento = elementosPlano.find(item => item.id === id);
    if(!elemento)
        return;

    const indice = segmentos.findIndex(segmento =>
        (segmento.desde === elemento.desde && segmento.hasta === elemento.hasta) ||
        (segmento.desde === elemento.hasta && segmento.hasta === elemento.desde)
    );
    if(indice < 0){
        alert("El tramo asociado ya no existe; no se puede editar este elemento.");
        return;
    }

    elementoPlanoSeleccionado = elemento.id;
    segmentoSeleccionado = indice;
    seleccionarSeccionTrabajo("recintos");
    tipoAberturaBorrador = segmentos[indice].apertura
        ? segmentos[indice].apertura.tipo
        : null;
    previsualizacionDimension = null;
    document.querySelector('[data-section="rooms"]').open = true;
    document.getElementById("detalleInstalaciones").open = true;
    actualizar();
    const campo = document.querySelector('input[name="tipoElementoPlano"]:checked');
    campo.focus({ preventScroll: true });
    campo.scrollIntoView({ block: "center", inline: "nearest" });
}

function eliminarElementoPlano(id){

    if(!elementosPlano.some(elemento => elemento.id === id))
        return;

    guardarEstado();
    elementosPlano = elementosPlano.filter(elemento => elemento.id !== id);
    if(elementoPlanoSeleccionado === id)
        elementoPlanoSeleccionado = null;
    if(elementoPlanoResaltado === id)
        elementoPlanoResaltado = null;
    actualizar();
}

function etiquetaTipoPuerta(modelo){

    return {
        exterior: "Puerta exterior",
        simple: "Puerta simple",
        doble: "Puerta doble",
        arco: "Arco"
    }[modelo] || "Puerta";
}

function actualizarAlturas(){

    const contenedor = document.getElementById("listaAlturas");
    const paredesAbiertas = new Set(
        [...contenedor.querySelectorAll("[data-paint-wall-notes][open]")]
            .map(detalle => detalle.dataset.paintWallNotes)
    );
    const techoAbierto = new Set(
        [...contenedor.querySelectorAll("[data-ceiling-paint-notes][open]")]
            .map(detalle => detalle.dataset.ceilingPaintNotes)
    );
    paredResaltada = null;
    if(!areas.length){
        contenedor.innerHTML =
            '<p class="empty-state">Cierra un recinto para asignar su altura.</p>';
        return;
    }

    contenedor.innerHTML = areas.map((area, indice) => {
        const altura = Number.isFinite(area.height)
            ? area.height
            : "";
        const paredes = area.paintWalls || [];
        const paredesHtml = paredes.map((pared, paredIndice) => {
            const detalles = normalizarDetallesPintura(area.paintDetails)[pared.key] || {
                color: "",
                tienda: "",
                fecha: "",
                notas: ""
            };
            return `
                <div class="wall-paint-card" data-paint-wall-card="${escaparHTML(pared.key)}">
                    <label class="paint-choice wall-paint-choice" data-paint-wall-row="${escaparHTML(pared.key)}">
                        <input type="checkbox" data-room-id="${area.id}"
                            data-paint-wall="${escaparHTML(pared.key)}"
                            ${pared.selected ? "checked" : ""}>
                        <span>
                            <strong>Pared ${paredIndice + 1} (P${paredIndice + 1}) · ${pared.length.toFixed(2)} m</strong>
                            <small>${Number.isFinite(pared.surface)
                                ? `${pared.surface.toFixed(2)} m²`
                                : "añade altura"}</small>
                        </span>
                    </label>
                    <details class="wall-paint-notes"
                        data-paint-wall-notes="${escaparHTML(pared.key)}"
                        ${paredesAbiertas.has(pared.key) ? "open" : ""}>
                        <summary>
                            <span>Notas y datos de pintura</span>
                            <span class="wall-paint-summary-chevron" aria-hidden="true">⌄</span>
                        </summary>
                        <div class="wall-paint-meta" data-room-id="${area.id}" data-paint-wall-meta="${escaparHTML(pared.key)}">
                        <label class="wall-paint-color-field">Color
                            <span class="wall-paint-color-row">
                                <input type="text" maxlength="7" pattern="#[0-9A-Fa-f]{6}"
                                    placeholder="#FFFFFF" value="${escaparHTML(detalles.color)}"
                                    data-wall-field="color"
                                    aria-label="Código de color HEX">
                                <input type="color" value="${detalles.color || "#ffffff"}"
                                    data-wall-field="color-picker"
                                    aria-label="Paleta de color">
                                <span class="wall-paint-swatch"
                                    data-wall-swatch
                                    style="--wall-color:${detalles.color || "#ffffff"}"
                                    aria-label="Vista previa del color"></span>
                            </span>
                        </label>
                        <label>Tienda
                            <input type="text" maxlength="160" value="${escaparHTML(detalles.tienda)}"
                                data-wall-field="tienda" placeholder="Ej.: Leroy Merlin">
                        </label>
                        <label>Fecha
                            <input type="date" value="${escaparHTML(detalles.fecha)}"
                                data-wall-field="fecha">
                        </label>
                        <label class="wall-paint-notes-field">Notas
                            <textarea rows="2" maxlength="500" data-wall-field="notas"
                                placeholder="Marca, acabado, lote…">${escaparHTML(detalles.notas)}</textarea>
                        </label>
                        <button type="button" class="btn-secundario wall-paint-save"
                            data-save-wall-paint="${escaparHTML(pared.key)}"
                            data-room-id="${area.id}">Guardar datos de pared</button>
                        </div>
                    </details>
                </div>
            `;
        }).join("");
        const elementos = [...new Set(
            paredes.flatMap(pared => pared.openings)
        )];
        const elementosHtml = elementos.length
            ? elementos.map(segmentoIndice => {
                const segmento = segmentos[segmentoIndice];
                const apertura = segmento && segmento.apertura;
                if(!apertura)
                    return "";
                const titulo = apertura.tipo === "puerta"
                    ? etiquetaTipoPuerta(apertura.modelo)
                    : "Ventana";
                const detalle = apertura.tipo === "puerta"
                    ? `${apertura.bisagra} · abre hacia ${apertura.sentido}`
                    : `${apertura.cantidad} ${apertura.cantidad === 1 ? "unidad" : "unidades"}`;
                return `
                    <button type="button" class="room-opening-button"
                        data-segment-index="${segmentoIndice}">
                        <span class="opening-color-dot ${apertura.tipo}"></span>
                        <span><strong>${titulo}</strong>
                            <small>Tramo ${segmentoIndice + 1} · ${detalle}</small>
                        </span>
                    </button>
                `;
            }).join("")
            : '<p class="room-empty-note">Sin puertas ni ventanas en este recinto.</p>';
        const instalacionesRecinto = elementosPlano.filter(elemento =>
            elemento.roomId === area.id
        );
        const instalacionesHtml = instalacionesRecinto.length
            ? instalacionesRecinto.map(elemento => {
                const indiceTramo = segmentos.findIndex(segmento =>
                    (segmento.desde === elemento.desde &&
                        segmento.hasta === elemento.hasta) ||
                    (segmento.desde === elemento.hasta &&
                        segmento.hasta === elemento.desde)
                );
                const tramo = indiceTramo >= 0 ? segmentos[indiceTramo] : null;
                const distancia = tramo
                    ? (tramo.len * elemento.posicion).toFixed(2)
                    : "—";
                return `
                    <button type="button"
                        class="room-opening-button room-installation-button"
                        data-plan-element-id="${elemento.id}"
                        style="--installation-color:${colorElementoPlano(elemento.tipo)}">
                        <span class="installation-mark" style="--marker-color:${colorElementoPlano(elemento.tipo)}">
                            ${abreviaturaElementoPlano(elemento.tipo)}
                        </span>
                        <span><strong>${etiquetaElementoPlano(elemento.tipo)}</strong>
                            <small>Tramo ${indiceTramo >= 0 ? indiceTramo + 1 : "—"} ·
                                ${distancia} m desde el inicio ·
                                ${Number.isFinite(elemento.altura) ? `${elemento.altura.toFixed(2)} m de altura` : "Sin altura"} ·
                                ${elemento.cantidad} unidad(es)</small>
                            ${elemento.nota ? `<small>Nota: ${escaparHTML(elemento.nota)}</small>` : ""}
                        </span>
                    </button>
                `;
            }).join("")
            : '<p class="room-empty-note">Sin instalaciones en este recinto.</p>';
        const todasParedesSeleccionadas = paredes.length > 0 &&
            paredes.every(pared => pared.selected);
        const detallesTecho = normalizarDetallesPintura(area.paintDetails).techo || {
            color: "",
            tienda: "",
            fecha: "",
            notas: ""
        };
        const zonas = area.ceilingSteps.map((zona, zonaIndice) => `
            <div class="ceiling-zone-row">
                <span>Zona ${zonaIndice + 1}: ${zona.height.toFixed(2)} m ·
                    ${areaDePuntos(zona.vertices).toFixed(2)} m²</span>
                <button type="button" class="remove-zone-button"
                    data-room-id="${area.id}" data-zone-index="${zonaIndice}"
                    aria-label="Eliminar zona ${zonaIndice + 1}">×</button>
            </div>
        `).join("");
        const editando = zonaTechoEnEdicion &&
            zonaTechoEnEdicion.areaId === area.id;

        return `
            <details class="room-height-card" data-room-id="${area.id}"
                ${recintosExpandidos.has(area.id) ? "open" : ""}>
                <summary class="room-height-heading">
                    <span class="room-heading-copy">
                    <strong>Recinto ${indice + 1}</strong>
                    </span>
                    <span class="room-area-badge">${area.area.toFixed(2)} m²</span>
                    <span class="room-chevron" aria-hidden="true">⌄</span>
                </summary>
                <div class="room-height-content">
                <section class="room-group">
                    <h3>Altura y techo</h3>
                    <div class="room-calculation">
                        <span>Volumen: <strong>${formatearMedida(area.volume, "m³", area.height, area.errorZona)}</strong></span>
                        <span>Pintura seleccionada: <strong>${formatearMedida(area.paintArea, "m²", area.height, area.errorZona)}</strong></span>
                    </div>
                    <label class="field-label" for="altura-${area.id}">
                        Altura general <span>metros</span>
                    </label>
                    <input type="number" class="room-height-input"
                        id="altura-${area.id}" min="0.1" step="0.01"
                        placeholder="Ej.: 2.50" value="${altura}"
                        data-room-id="${area.id}">
                    ${zonas ? `<div class="ceiling-zone-list">${zonas}</div>` : ""}
                    ${
                        editando
                            ? `
                            <p class="zone-instructions">
                                Haz clic en un vértice del recinto para iniciar,
                                o en el plano para elegir un punto libre. Usa las
                                flechas y la distancia para trazar el contorno;
                                vuelve al inicio para cerrarlo.
                                <strong>Puntos: ${zonaTechoEnEdicion.points.length}</strong>
                            </p>
                            ${mensajeZonaTecho
                                ? `<p class="zone-error">${mensajeZonaTecho}</p>`
                                : ""}
                            <label class="field-label" for="alturaZona">
                                Altura de esta zona <span>metros</span>
                            </label>
                            <input type="number" id="alturaZona" min="0.1" step="0.01"
                                placeholder="Ej.: 3.00"
                                value="${zonaTechoEnEdicion.height || ""}">
                            <button type="button" class="btn-secundario"
                                onclick="cerrarContornoZonaTecho()"
                                ${zonaTechoEnEdicion.points.length < 3 || zonaTechoEnEdicion.closed ? "disabled" : ""}>
                                ${zonaTechoEnEdicion.closed ? "Contorno cerrado" : "Cerrar contorno"}
                            </button>
                            <button type="button" class="btn-principal"
                                onclick="guardarZonaTecho()"
                                ${zonaTechoEnEdicion.closed ? "" : "disabled"}>
                                Guardar zona
                            </button>
                            <button type="button" class="btn-secundario"
                                onclick="cancelarZonaTecho()">Cancelar</button>
                            `
                            : `
                            <button type="button" class="btn-secundario btn-add-zone"
                                data-room-id="${area.id}"
                                ${Number.isFinite(area.height) ? "" : "disabled"}>
                                Marcar escalón de techo
                            </button>
                            `
                    }
                </section>
                <section class="room-group room-elements-group">
                    <h3>Puertas y ventanas</h3>
                    <div class="room-openings">${elementosHtml}</div>
                </section>
                <section class="room-group room-installations-group">
                    <h3>Instalaciones</h3>
                    <div class="room-openings">${instalacionesHtml}</div>
                </section>
                ${seccionTrabajo === "pintura" ? `
                <section class="room-group room-paint-group">
                    <div class="room-paint-heading">
                        <h3>Superficies para pintar</h3>
                        <button type="button" class="text-button room-select-all-paint"
                            data-room-id="${area.id}">
                            Todo el recinto
                        </button>
                    </div>
                    <div class="wall-paint-card ceiling-paint-card"
                        data-ceiling-paint-card="${area.id}">
                        <label class="paint-choice wall-paint-choice">
                            <input type="checkbox" data-room-id="${area.id}"
                                data-paint-ceiling
                                ${area.paintSelection.ceiling ? "checked" : ""}>
                            <span><strong>Techo completo · ${Number.isFinite(area.ceilingSurface)
                                ? `${area.ceilingSurface.toFixed(2)} m²`
                                : "revisa altura y escalones"}</strong></span>
                        </label>
                        <details class="wall-paint-notes"
                            data-ceiling-paint-notes="${area.id}"
                            ${techoAbierto.has(area.id) ? "open" : ""}>
                            <summary>
                                <span>Notas y datos de pintura</span>
                                <span class="wall-paint-summary-chevron" aria-hidden="true">⌄</span>
                            </summary>
                        <div class="wall-paint-meta ceiling-paint-meta"
                            data-room-id="${area.id}" data-ceiling-paint-meta="techo">
                            <label class="wall-paint-color-field">Color
                                <span class="wall-paint-color-row">
                                    <input type="text" maxlength="7" pattern="#[0-9A-Fa-f]{6}"
                                        placeholder="#FFFFFF" value="${escaparHTML(detallesTecho.color)}"
                                        data-wall-field="color"
                                        aria-label="Código de color HEX">
                                    <input type="color" value="${detallesTecho.color || "#ffffff"}"
                                        data-wall-field="color-picker"
                                        aria-label="Paleta de color">
                                    <span class="wall-paint-swatch"
                                        data-wall-swatch
                                        style="--wall-color:${detallesTecho.color || "#ffffff"}"
                                        aria-label="Vista previa del color"></span>
                                </span>
                            </label>
                            <label>Tienda
                                <input type="text" maxlength="160" value="${escaparHTML(detallesTecho.tienda)}"
                                    data-wall-field="tienda" placeholder="Ej.: Leroy Merlin">
                            </label>
                            <label>Fecha
                                <input type="date" value="${escaparHTML(detallesTecho.fecha)}"
                                    data-wall-field="fecha">
                            </label>
                            <label class="wall-paint-notes-field">Notas
                                <textarea rows="2" maxlength="500" data-wall-field="notas"
                                    placeholder="Marca, acabado, lote…">${escaparHTML(detallesTecho.notas)}</textarea>
                            </label>
                            <button type="button" class="btn-secundario wall-paint-save"
                                data-save-ceiling-paint="${area.id}"
                                data-room-id="${area.id}">Guardar datos del techo</button>
                        </div>
                        </details>
                    </div>
                    <div class="room-wall-heading">
                        <strong>Paredes</strong>
                        <button type="button" class="text-button room-select-walls"
                            data-room-id="${area.id}">
                            ${todasParedesSeleccionadas ? "Quitar todas" : "Seleccionar todas"}
                        </button>
                    </div>
                    <p class="room-empty-note">Abre el recinto o pulsa una de sus opciones para ver sus números P en el plano.</p>
                    ${paredesHtml || '<p class="room-empty-note">No se han detectado paredes.</p>'}
                </section>
                ` : ""}
                </div>
            </details>
        `;
    }).join("");

    contenedor.querySelectorAll(".room-height-card").forEach(card => {
        card.addEventListener("toggle", () => {
            if(!card.isConnected)
                return;
            if(card.open){
                recintosExpandidos.add(card.dataset.roomId);
            }else{
                recintosExpandidos.delete(card.dataset.roomId);
                if(recintoSeleccionado === card.dataset.roomId){
                    recintoSeleccionado = null;
                    dibujar();
                }
            }
        });
    });
    contenedor.querySelectorAll(".wall-paint-card").forEach(card => {
        card.addEventListener("toggle", () => {
        });
        card.querySelector("[data-paint-wall]")?.addEventListener("click", event => {
            event.stopPropagation();
        });
        card.querySelector("[data-paint-ceiling]")?.addEventListener("click", event => {
            event.stopPropagation();
        });
    });
}

function formatearMedida(valor, unidad, altura, errorZona){

    return Number.isFinite(valor)
        ? `${valor.toFixed(2)} ${unidad}`
        : errorZona
            ? "Revisa zona"
            : Number.isFinite(altura)
                ? "Revisa altura o zonas"
                : "Configura la altura";
}

function actualizarConsumos(){

    const volumenCompleto = areas.every(area => Number.isFinite(area.volume));
    const pinturaCompleta = areas.every(area =>
        Number.isFinite(area.paintArea)
    );
    const volumen = areas.reduce((total, area) =>
        total + (Number.isFinite(area.volume) ? area.volume : 0), 0);
    const superficie = areas.reduce((total, area) =>
        total + (Number.isFinite(area.paintArea) ? area.paintArea : 0), 0);
    const litros = superficie * capasPintura / coberturaPintura;

    document.getElementById("volumenTotal").textContent =
        !areas.length ? "0.00" : volumenCompleto ? volumen.toFixed(2) : "—";
    document.getElementById("superficiePintable").textContent =
        !areas.length ? "0.00" : pinturaCompleta ? superficie.toFixed(2) : "—";
    document.getElementById("litrosPintura").textContent =
        !areas.length ? "0.00" : pinturaCompleta ? litros.toFixed(2) : "—";
    document.getElementById("litrosDetalle").textContent =
        !areas.length ? "0.00" : pinturaCompleta ? litros.toFixed(2) : "—";
    document.getElementById("resumenHabitaciones").textContent =
        `${areas.length} ${areas.length === 1 ? "recinto" : "recintos"} · ${calcularAreaTotal().toFixed(2)} m²`;
    document.getElementById("estadoCalculos").textContent =
        !areas.length
            ? "Cierra un recinto para seleccionar superficies y calcular pintura."
            : pinturaCompleta && volumenCompleto
                ? "La pintura se calcula solo sobre las superficies seleccionadas."
                : areas.some(area => area.errorZona)
                    ? "Revisa las zonas de techo: deben quedar dentro del recinto y no solaparse."
                    : !pinturaCompleta
                        ? "Añade la altura de los recintos cuyas paredes quieras pintar."
                        : "Añade la altura general de cada recinto para calcular el volumen.";
    document.getElementById("coberturaPintura").value = coberturaPintura;
    document.getElementById("capasPintura").value = capasPintura;
}

function actualizarEstado(){

    const p = vertices[verticeActivo];

    if(!p)
        return;

    document.getElementById("estado").innerHTML =
        `
            <strong>Vértice ${verticeActivo + 1}</strong>
            <span>X ${p.x.toFixed(2)} m · Y ${p.y.toFixed(2)} m</span>
        `;
}

function actualizar(){
	
    recalcularAreas();
    const idsRecintos = new Set(areas.map(area => area.id));
    if(recintoEnfocado && !idsRecintos.has(recintoEnfocado)){
        recintoEnfocado = null;
        if(vistaCompletaAnterior){
            zoomPlano = vistaCompletaAnterior.zoom;
            desplazamientoPlano = {
                ...vistaCompletaAnterior.desplazamiento
            };
        }
        vistaCompletaAnterior = null;
        document.getElementById("btnVolverPlanoCompleto").hidden = true;
        actualizarIndicadorZoom();
    }
    recintosExpandidos.forEach(roomId => {
        if(!idsRecintos.has(roomId))
            recintosExpandidos.delete(roomId);
    });
    if(!idsRecintos.has(recintoSeleccionado))
        recintoSeleccionado = null;

    if(
        zonaTechoEnEdicion &&
        !areas.some(area => area.id === zonaTechoEnEdicion.areaId)
    ){
        zonaTechoEnEdicion = null;
        mensajeZonaTecho = "";
    }
    calcularDatosRecintos();
    document.querySelector(".panel").dataset.zoneEditing =
        String(Boolean(zonaTechoEnEdicion));

    actualizarAlturas();
    actualizarAberturas();
    actualizarElementosPlano();
    actualizarConsumos();

    document.getElementById(
        "perimetro"
    ).textContent =
        calcularLongitudMuros().toFixed(2);

    document.getElementById(
        "area"
    ).textContent =
        calcularAreaTotal().toFixed(2);

    document.getElementById(
        "verticeActivoInfo"
    ).textContent =
        verticeActivo + 1;

    actualizarEstado();

    actualizarControlesZonaTecho();
    actualizarListaDecoracion();
    dibujar();
}

function actualizarControlesZonaTecho(){

    const etiqueta = document.getElementById("longitudLabel");
    const boton = document.getElementById("btnAgregarTramo");
    if(!etiqueta || !boton)
        return;

    const dibujandoZona = Boolean(zonaTechoEnEdicion);
    etiqueta.innerHTML = dibujandoZona
        ? 'Distancia del escalón <span>en metros</span>'
        : 'Longitud <span>en metros</span>';
    boton.innerHTML = dibujandoZona
        ? 'Añadir tramo al escalón <span aria-hidden="true">＋</span>'
        : 'Añadir tramo <span aria-hidden="true">＋</span>';
    boton.disabled = dibujandoZona && (
        zonaTechoEnEdicion.closed ||
        zonaTechoEnEdicion.points.length === 0
    );
}

function seleccionarDireccion(dir){

    document.getElementById("direccion").value = dir;

    document.querySelectorAll(".dir-pill").forEach(b => {
        const activa = b.dataset.dir === dir;
        b.classList.toggle("active", activa);
        b.setAttribute("aria-pressed", activa);
    });
}


// =====================================================
// PUNTO DE PARTIDA
// =====================================================

function agregarSegmento(){

    const dir =
        document.getElementById(
            "direccion"
        ).value;

    const len =
        parseFloat(
            document.getElementById(
                "longitud"
            ).value
        );

    if(!Number.isFinite(len) || len <= 0){

        alert("Longitud incorrecta");

        return;
    }

    if(zonaTechoEnEdicion){
        agregarTramoZonaTecho(dir, len);
        return;
    }

    const origen =
        vertices[verticeActivo];

    let x = origen.x;
    let y = origen.y;

    switch(dir){

        case "R":
            x += len;
            break;

        case "L":
            x -= len;
            break;

        case "U":
            y += len;
            break;

        case "D":
            y -= len;
            break;
    }

	const existente =
		buscarVertice(x,y);

	const destinoId = existente
        ? existente.id
        : vertices.length;

    if(existeSegmento(verticeActivo, destinoId)){
        alert("Ya existe un tramo entre esos vértices");
        return;
    }

	guardarEstado();

    if(!existente){
        vertices.push({
            id: destinoId,
            x,
            y
        });
    }

	segmentos.push({

		desde: verticeActivo,
		hasta: destinoId,
		dir,
		len

	});

	verticeActivo =
		destinoId;

	document.getElementById(
		"longitud"
	).value = "";

	actualizar();

	document.getElementById(
		"longitud"
	).focus();
}

function pasoCuadricula(escala, objetivoPx = 26){

    const objetivoMetros = objetivoPx / escala;
    const potencia = Math.pow(10, Math.floor(Math.log10(objetivoMetros)));
    const factor = [1, 2, 5, 10].find(valor =>
        valor * potencia >= objetivoMetros
    );
    return factor * potencia;
}

function puntoSvgDesdeEvento(event){

    const punto = svg.createSVGPoint();
    punto.x = event.clientX;
    punto.y = event.clientY;
    return punto.matrixTransform(svg.getScreenCTM().inverse());
}

function actualizarIndicadorZoom(){

    document.getElementById("zoomNivel").textContent =
        `${Math.round(zoomPlano * 100)}%`;
}

function factorZoomVisual(){

    return Math.max(0.45, Math.min(2.2, zoomPlano));
}

function factorZoomTexto(){

    return Math.max(0.5, Math.min(1.6, zoomPlano));
}

function aplicarZoom(factor, centro = { x: 450, y: 350 }){

    const zoomAnterior = zoomPlano;
    const nuevoZoom = Math.max(0.35, Math.min(8, zoomPlano * factor));
    if(nuevoZoom === zoomAnterior)
        return;

    if(transformacionPlano){
        const proporcion = nuevoZoom / zoomAnterior;
        desplazamientoPlano.x = centro.x - 80 -
            (centro.x - 80 - desplazamientoPlano.x) * proporcion;
        desplazamientoPlano.y = centro.y - 620 +
            (620 + desplazamientoPlano.y - centro.y) * proporcion;
    }else{
        desplazamientoPlano = { x: 0, y: 0 };
    }

    zoomPlano = nuevoZoom;
    actualizarIndicadorZoom();
    dibujar();
}

function ajustarVistaRecinto(roomId){

    const recinto = areas.find(area => area.id === roomId);
    if(!recinto || !recinto.vertices.length || !vertices.length)
        return false;

    const puntos = recinto.vertices
        .map(id => vertices[id])
        .filter(Boolean);
    if(!puntos.length)
        return false;

    const minX = Math.min(...vertices.map(v => v.x));
    const maxX = Math.max(...vertices.map(v => v.x));
    const minY = Math.min(...vertices.map(v => v.y));
    const maxY = Math.max(...vertices.map(v => v.y));
    const escalaBase = Math.min(
        700 / Math.max(maxX - minX, 1),
        500 / Math.max(maxY - minY, 1)
    );
    const anchoRecinto = Math.max(
        Math.max(...puntos.map(p => p.x)) - Math.min(...puntos.map(p => p.x)),
        0.1
    );
    const altoRecinto = Math.max(
        Math.max(...puntos.map(p => p.y)) - Math.min(...puntos.map(p => p.y)),
        0.1
    );
    const escalaObjetivo = Math.min(
        660 / anchoRecinto,
        500 / altoRecinto
    );
    zoomPlano = Math.max(
        0.35,
        Math.min(8, escalaObjetivo / escalaBase)
    );

    const centroX = (Math.min(...puntos.map(p => p.x)) +
        Math.max(...puntos.map(p => p.x))) / 2;
    const centroY = (Math.min(...puntos.map(p => p.y)) +
        Math.max(...puntos.map(p => p.y))) / 2;
    desplazamientoPlano = {
        x: 450 - ((centroX - minX) * escalaBase * zoomPlano + 80),
        y: 350 - (620 - (centroY - minY) * escalaBase * zoomPlano)
    };
    return true;
}

function ajustarPlanoCompleto(){

    if(!recintoEnfocado){
        zoomPlano = 1;
        desplazamientoPlano = { x: 0, y: 0 };
    }else{
        ajustarVistaRecinto(recintoEnfocado);
    }
    actualizarIndicadorZoom();
    dibujar();
}

function crearLineaPlano(
    x1,
    y1,
    x2,
    y2,
    color,
    grosor,
    dasharray,
    factorVisual = 1
){

    const linea = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "line"
    );
    linea.setAttribute("x1", x1);
    linea.setAttribute("y1", y1);
    linea.setAttribute("x2", x2);
    linea.setAttribute("y2", y2);
    linea.setAttribute("stroke", color);
    linea.setAttribute("stroke-width", grosor * factorVisual);
    linea.setAttribute("stroke-linecap", "round");
    linea.setAttribute("pointer-events", "none");
    if(dasharray){
        linea.setAttribute(
            "stroke-dasharray",
            dasharray.split(/\s+/)
                .map(valor => Number(valor) * factorVisual)
                .join(" ")
        );
    }
    svg.appendChild(linea);
    return linea;
}

function dibujarCuadriculaVacia(){

    const paso = 25 * zoomPlano;
    for(let indice = 0; indice * paso <= 900; indice++){
        const x = indice * paso;
        const principal = indice % 4 === 0;
        crearLineaPlano(
            x, 0, x, 700,
            principal ? "#e7edf4" : "#f2f5f9",
            principal ? 1 : 0.7
        );
    }

    for(let indice = 0; indice * paso <= 700; indice++){
        const y = indice * paso;
        const principal = indice % 4 === 0;
        crearLineaPlano(
            0, y, 900, y,
            principal ? "#e7edf4" : "#f2f5f9",
            principal ? 1 : 0.7
        );
    }
}

function dibujarCuadriculaPlano(minX, minY, escala, panX, panY){

    const paso = pasoCuadricula(escala);
    const primerX = Math.floor(
        (minX + (-80 - panX) / escala) / paso
    );
    const ultimoX = Math.ceil(
        (minX + (820 - panX) / escala) / paso
    );
    const primerY = Math.floor(
        (minY + (panY - 80) / escala) / paso
    );
    const ultimoY = Math.ceil(
        (minY + (panY + 620) / escala) / paso
    );

    for(let indice = primerX; indice <= ultimoX; indice++){
        const x = (indice * paso - minX) * escala + 80 + panX;
        const principal = indice % 4 === 0;
        crearLineaPlano(
            x, 0, x, 700,
            principal ? "#e5ebf2" : "#f1f4f8",
            principal ? 1 : 0.7
        );
    }

    for(let indice = primerY; indice <= ultimoY; indice++){
        const y = 620 - (indice * paso - minY) * escala + panY;
        const principal = indice % 4 === 0;
        crearLineaPlano(
            0, y, 900, y,
            principal ? "#e5ebf2" : "#f1f4f8",
            principal ? 1 : 0.7
        );
    }
}

function ladoInteriorSegmento(segmento){

    const inicio = vertices[segmento.desde];
    const fin = vertices[segmento.hasta];
    const medio = {
        x: (inicio.x + fin.x) / 2,
        y: (inicio.y + fin.y) / 2
    };

    for(const area of areas){
        const puntos = puntosDelRecinto(area);
        for(let i = 0; i < puntos.length; i++){
            const a = puntos[i];
            const b = puntos[(i + 1) % puntos.length];
            if(
                puntoSobreArista(inicio, a, b) &&
                puntoSobreArista(fin, a, b)
            ){
                const interior = puntoInteriorEnArista(
                    puntos,
                    inicio,
                    fin
                );
                if(interior){
                    const dx = interior.x - medio.x;
                    const dy = interior.y - medio.y;
                    const longitud = Math.hypot(dx, dy);
                    return {
                        x: dx / longitud,
                        y: dy / longitud
                    };
                }
            }
        }
    }

    const dx = fin.x - inicio.x;
    const dy = fin.y - inicio.y;
    const longitud = Math.hypot(dx, dy) || 1;
    return {
        x: -dy / longitud,
        y: dx / longitud
    };
}

function dibujarTapasAbertura(a, b, color, grosor){

    const escala = factorZoomVisual();
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const longitud = Math.hypot(dx, dy) || 1;
    const nx = -dy / longitud * 4 * escala;
    const ny = dx / longitud * 4 * escala;
    crearLineaPlano(
        a.x - nx, a.y - ny, a.x + nx, a.y + ny,
        color, grosor, undefined, escala
    );
    crearLineaPlano(
        b.x - nx, b.y - ny, b.x + nx, b.y + ny,
        color, grosor, undefined, escala
    );
}

function dibujarHojaPuerta(hinge, cierre, ladoApertura, color, grosor){

    const escala = factorZoomVisual();
    const radio = Math.hypot(cierre.x - hinge.x, cierre.y - hinge.y);
    if(radio <= 1e-6)
        return;

    const abierto = {
        x: hinge.x + ladoApertura.x * radio,
        y: hinge.y + ladoApertura.y * radio
    };
    const vx = cierre.x - hinge.x;
    const vy = cierre.y - hinge.y;
    const wx = abierto.x - hinge.x;
    const wy = abierto.y - hinge.y;
    const sweep = vx * wy - vy * wx >= 0 ? 1 : 0;
    const arco = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "path"
    );
    arco.setAttribute(
        "d",
        `M ${cierre.x} ${cierre.y} A ${radio} ${radio} 0 0 ${sweep} ${abierto.x} ${abierto.y}`
    );
    arco.setAttribute("fill", "none");
    arco.setAttribute("stroke", color);
    arco.setAttribute(
        "stroke-width",
        Math.max(escala, (grosor - 0.4) * escala)
    );
    arco.setAttribute("pointer-events", "none");
    svg.appendChild(arco);

    crearLineaPlano(
        hinge.x, hinge.y, abierto.x, abierto.y,
        color, grosor, undefined, escala
    );
}

function ladoAperturaPuerta(segmento){

    const interior = ladoInteriorSegmento(segmento);
    const sentido = segmento.apertura.sentido === "fuera" ? -1 : 1;
    return {
        x: interior.x * sentido,
        y: -interior.y * sentido
    };
}

function dibujarPuertaEnPlano(segmento, a, b, color, grosor){

    const escalaTexto = factorZoomTexto();
    dibujarTapasAbertura(a, b, color, grosor);
    const proporcion = (segmento.apertura.marco || 0) / segmento.len;
    const interiorA = {
        x: a.x + (b.x - a.x) * proporcion,
        y: a.y + (b.y - a.y) * proporcion
    };
    const interiorB = {
        x: b.x - (b.x - a.x) * proporcion,
        y: b.y - (b.y - a.y) * proporcion
    };
    if(proporcion > 0){
        const escala = factorZoomVisual();
        crearLineaPlano(a.x, a.y, interiorA.x, interiorA.y, color, 8, undefined, escala)
            .setAttribute("stroke-linecap", "butt");
        crearLineaPlano(interiorB.x, interiorB.y, b.x, b.y, color, 8, undefined, escala)
            .setAttribute("stroke-linecap", "butt");
        dibujarTapasAbertura(interiorA, interiorB, color, grosor);
    }
    if(segmento.apertura.modelo === "arco"){
        const etiqueta = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "text"
        );
        etiqueta.setAttribute("x", (a.x + b.x) / 2);
        etiqueta.setAttribute("y", (a.y + b.y) / 2 - 9 * escalaTexto);
        etiqueta.setAttribute("text-anchor", "middle");
        etiqueta.setAttribute("font-size", 10 * escalaTexto);
        etiqueta.setAttribute("font-weight", "700");
        etiqueta.setAttribute("fill", color);
        etiqueta.setAttribute("stroke", "#fff");
        etiqueta.setAttribute("stroke-width", 3 * escalaTexto);
        etiqueta.setAttribute("paint-order", "stroke");
        etiqueta.setAttribute("pointer-events", "none");
        etiqueta.textContent = "ARCO";
        svg.appendChild(etiqueta);
        return;
    }

    const interior = ladoInteriorSegmento(segmento);
    const ladoApertura = ladoAperturaPuerta(segmento);
    const inicio = vertices[segmento.desde];
    const fin = vertices[segmento.hasta];
    const viewerRight = {
        x: -interior.y,
        y: interior.x
    };
    const productoDerecha =
        ((fin.x - inicio.x) * viewerRight.x +
            (fin.y - inicio.y) * viewerRight.y);
    const bisagraB = segmento.apertura.modelo === "doble"
        ? false
        : segmento.apertura.bisagra === "derecha"
            ? productoDerecha > 0
            : productoDerecha < 0;

    if(segmento.apertura.modelo === "doble"){
        const medio = {
            x: (interiorA.x + interiorB.x) / 2,
            y: (interiorA.y + interiorB.y) / 2
        };
        dibujarHojaPuerta(interiorA, medio, ladoApertura, color, grosor);
        dibujarHojaPuerta(interiorB, medio, ladoApertura, color, grosor);
        return;
    }

    const hinge = bisagraB ? interiorB : interiorA;
    const cierre = bisagraB ? interiorA : interiorB;
    dibujarHojaPuerta(hinge, cierre, ladoApertura, color, grosor);
}

function dibujarVentanaEnPlano(segmento, a, b, color){

    const escala = factorZoomVisual();
    const escalaTexto = factorZoomTexto();
    dibujarTapasAbertura(a, b, color, 1.5);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const longitud = Math.hypot(dx, dy) || 1;
    const nx = -dy / longitud * 2.5 * escala;
    const ny = dx / longitud * 2.5 * escala;
    crearLineaPlano(
        a.x - nx, a.y - ny, b.x - nx, b.y - ny,
        color, 1.6, undefined, escala
    );
    crearLineaPlano(
        a.x + nx, a.y + ny, b.x + nx, b.y + ny,
        color, 1.6, undefined, escala
    );

    if(segmento.apertura.cantidad > 1){
        const interior = ladoInteriorSegmento(segmento);
        const centroX = (a.x + b.x) / 2 + interior.x * 11 * escala;
        const centroY = (a.y + b.y) / 2 - interior.y * 11 * escala;
        const etiqueta = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "text"
        );
        etiqueta.setAttribute("x", centroX);
        etiqueta.setAttribute("y", centroY);
        etiqueta.setAttribute("text-anchor", "middle");
        etiqueta.setAttribute("font-size", 10 * escalaTexto);
        etiqueta.setAttribute("font-weight", "700");
        etiqueta.setAttribute("fill", color);
        etiqueta.setAttribute("stroke", "#fff");
        etiqueta.setAttribute("stroke-width", 3 * escalaTexto);
        etiqueta.setAttribute("paint-order", "stroke");
        etiqueta.setAttribute("pointer-events", "none");
        etiqueta.textContent = `×${segmento.apertura.cantidad}`;
        svg.appendChild(etiqueta);
    }
}

function tramoPerteneceAlRecinto(segmento, recinto){

    return obtenerTramosRecinto(recinto).some(tramo =>
        tramo.segmento === segmento
    );
}

function obtenerTramosRecinto(recinto){

    const intervalosPorTramo = new Map();
    const segmentosOrdenados = segmentos.map((segmento, indice) => {
        const inicio = vertices[segmento.desde];
        const fin = vertices[segmento.hasta];
        if(!inicio || !fin)
            return null;
        return {
            segmento,
            indice,
            inicio,
            fin,
            completo: tramoEnBordeRecinto(segmento, recinto),
            longitud: distanciaPuntos(inicio, fin)
        };
    }).filter(Boolean).sort((primero, segundo) =>
        Number(Boolean(segundo.segmento.apertura)) -
            Number(Boolean(primero.segmento.apertura)) ||
        Number(segundo.completo) - Number(primero.completo) ||
        segundo.longitud - primero.longitud ||
        primero.indice - segundo.indice
    );

    recinto.vertices.forEach((id, indice) => {
        const a = vertices[id];
        const b = vertices[recinto.vertices[(indice + 1) % recinto.vertices.length]];
        const longitud = distanciaPuntos(a, b);
        if(longitud <= 1e-10)
            return;

        // Conserva las aberturas y después prioriza los tramos completos más largos.
        const candidatos = segmentosOrdenados.map(candidato => {
            const solapamiento = solapamientoEnArista(a, b, candidato.inicio, candidato.fin);
            return solapamiento
                ? { ...candidato, ...solapamiento }
                : null;
        }).filter(Boolean);

        let libres = [{ desde: 0, hasta: longitud }];
        candidatos.forEach(candidato => {
            const restantes = [];
            libres.forEach(intervalo => {
                const desde = Math.max(intervalo.desde, candidato.desde);
                const hasta = Math.min(intervalo.hasta, candidato.hasta);
                if(hasta - desde <= 1e-8){
                    restantes.push(intervalo);
                    return;
                }
                if(desde - intervalo.desde > 1e-8)
                    restantes.push({ desde: intervalo.desde, hasta: desde });
                if(intervalo.hasta - hasta > 1e-8)
                    restantes.push({ desde: hasta, hasta: intervalo.hasta });

                const punto = distancia => ({
                    x: a.x + (b.x - a.x) * distancia / longitud,
                    y: a.y + (b.y - a.y) * distancia / longitud
                });
                const dx = candidato.fin.x - candidato.inicio.x;
                const dy = candidato.fin.y - candidato.inicio.y;
                const longitudCuadrada = dx * dx + dy * dy;
                const parametro = p =>
                    ((p.x - candidato.inicio.x) * dx +
                        (p.y - candidato.inicio.y) * dy) / longitudCuadrada;
                const t1 = parametro(punto(desde));
                const t2 = parametro(punto(hasta));
                if(!intervalosPorTramo.has(candidato.indice))
                    intervalosPorTramo.set(candidato.indice, []);
                intervalosPorTramo.get(candidato.indice).push({
                    desde: Math.max(0, Math.min(t1, t2)),
                    hasta: Math.min(1, Math.max(t1, t2))
                });
            });
            libres = restantes;
        });
    });

    const resultado = [];
    intervalosPorTramo.forEach((intervalos, indice) => {
        const segmento = segmentos[indice];
        intervalos.sort((a, b) => a.desde - b.desde);
        const unidos = [];
        intervalos.forEach(intervalo => {
            const ultimo = unidos[unidos.length - 1];
            if(ultimo && intervalo.desde <= ultimo.hasta + 1e-8)
                ultimo.hasta = Math.max(ultimo.hasta, intervalo.hasta);
            else
                unidos.push({ ...intervalo });
        });
        const inicio = vertices[segmento.desde];
        const fin = vertices[segmento.hasta];
        const punto = t => ({
            x: inicio.x + (fin.x - inicio.x) * t,
            y: inicio.y + (fin.y - inicio.y) * t
        });
        unidos.forEach(intervalo => resultado.push({
            segmento,
            indice,
            inicio: punto(intervalo.desde),
            fin: punto(intervalo.hasta),
            desde: intervalo.desde,
            hasta: intervalo.hasta
        }));
    });
    return resultado;
}

function leerCookie(nombre){
    const entrada = document.cookie
        .split("; ")
        .find(fila => fila.startsWith(`${nombre}=`));
    return entrada ? decodeURIComponent(entrada.slice(nombre.length + 1)) : null;
}

function cargarPlantillasDecoracion(){
    try{
        const guardadas = JSON.parse(
            leerCookie("decoracion_personalizada") || "[]"
        );
        plantillasDecoracionPersonalizadas = Array.isArray(guardadas)
            ? guardadas.filter(elemento =>
                elemento &&
                typeof elemento.nombre === "string" &&
                Number.isFinite(Number(elemento.ancho)) &&
                Number.isFinite(Number(elemento.alto)) &&
                ["rectangular", "redondo", "ovalado", "triangular", "trapezoidal", "pentagonal", "libre"]
                    .includes(elemento.forma)
            ).map(elemento => ({
                nombre: elemento.nombre,
                ancho: Number(elemento.ancho),
                alto: Number(elemento.alto),
                forma: elemento.forma,
                color: /^#[0-9a-f]{6}$/i.test(elemento.color)
                    ? elemento.color
                    : "#475569",
                puntos: elemento.forma === "libre" &&
                    Array.isArray(elemento.puntos)
                    ? elemento.puntos.filter(punto =>
                        punto && Number.isFinite(Number(punto.x)) &&
                        Number.isFinite(Number(punto.y))
                    ).map(punto => ({
                        x: Number(punto.x),
                        y: Number(punto.y)
                    }))
                    : null
            }))
            : [];
    }catch(error){
        plantillasDecoracionPersonalizadas = [];
    }
    renderizarPlantillasDecoracion();
}

function guardarPlantillasDecoracion(){
    const valor = encodeURIComponent(JSON.stringify(
        plantillasDecoracionPersonalizadas
    ));
    document.cookie =
        `decoracion_personalizada=${valor}; max-age=31536000; path=/; samesite=lax`;
}

function renderizarPlantillasDecoracion(){
    const contenedor = document.getElementById("galeriaDecoracionPredefinida");
    if(!contenedor)
        return;
    contenedor.querySelectorAll("[data-custom-decoration='true']").forEach(boton =>
        boton.remove()
    );
    plantillasDecoracionPersonalizadas.forEach((plantilla, indice) => {
        const boton = document.createElement("button");
        boton.type = "button";
        boton.dataset.customDecoration = "true";
        boton.dataset.name = plantilla.nombre;
        boton.dataset.width = String(plantilla.ancho);
        boton.dataset.height = String(plantilla.alto);
        boton.dataset.shape = plantilla.forma;
        boton.dataset.color = plantilla.color;
        boton.innerHTML =
            `<span class="decoration-preview ${plantilla.forma}" ` +
            `style="--element-color:${plantilla.color}"></span>` +
            `<strong>${plantilla.nombre}</strong>` +
            `<small>${plantilla.ancho.toFixed(2)} × ${plantilla.alto.toFixed(2)} m</small>`;
        boton.addEventListener("click", () => {
            crearElementoDecoracion(
                plantilla.nombre,
                plantilla.ancho,
                plantilla.alto,
                plantilla.forma,
                plantilla.color,
                plantilla.puntos
            );
        });
        contenedor.appendChild(boton);
    });
}

function crearElementoDecoracion(nombre, ancho, alto, forma, color = "#2563eb", puntos = null){
    const anchoValido = Number(ancho);
    const altoValido = Number(alto);
    if(!nombre.trim() || !Number.isFinite(anchoValido) || !Number.isFinite(altoValido) ||
        anchoValido <= 0 || altoValido <= 0)
        return;

    guardarEstado();
    let centroX = 0.5 + ((elementosDecoracion.length % 4) * 0.35);
    let centroY = 0.5 + ((elementosDecoracion.length % 3) * 0.35);
    if(transformacionPlano){
        centroX = transformacionPlano.minX +
            (450 - 80 - transformacionPlano.desplazamientoX) /
            transformacionPlano.escala;
        centroY = transformacionPlano.minY +
            (620 + transformacionPlano.desplazamientoY - 350) /
            transformacionPlano.escala;
    }
    elementosDecoracion.push({
        id: siguienteIdDecoracion++,
        nombre: nombre.trim(),
        ancho: anchoValido,
        alto: altoValido,
        forma,
        color,
        rotacion: 0,
        puntos: Array.isArray(puntos) ? puntos.map(punto => ({ ...punto })) : null,
        potencia: "",
        fechaCompra: "",
        tienda: "",
        tara: "",
        notas: "",
        x: centroX - anchoValido / 2,
        y: centroY - altoValido / 2
    });
    actualizarListaDecoracion();
    dibujar();
}

function enfocarElementoDecoracionEnMenu(id){
    if(seccionTrabajo !== "decoracion")
        return;
    actualizarListaDecoracion();
    const detalles = [...document.querySelectorAll("#listaElementosDecoracion .decoration-notes")]
        .find(elemento => {
            const campo = elemento.querySelector("[data-decoration-id]");
            return campo && Number(campo.dataset.decorationId) === id;
        });
    if(!detalles)
        return;
    detalles.open = true;
    const tarjeta = detalles.closest(".decoration-item");
    tarjeta && tarjeta.scrollIntoView({
        behavior: "smooth",
        block: "center"
    });
    if(tarjeta){
        tarjeta.classList.add("decoration-item-selected");
        setTimeout(() => tarjeta.classList.remove("decoration-item-selected"), 1400);
    }
    const primerCampo = detalles.querySelector("input, textarea");
    primerCampo && primerCampo.focus({
        preventScroll: true
    });
}

function actualizarListaDecoracion(){
    const contenedor = document.getElementById("listaElementosDecoracion");
    if(!contenedor)
        return;
    contenedor.innerHTML = elementosDecoracion.length
        ? elementosDecoracion.map(elemento => `
            <div class="decoration-item">
                <div class="decoration-item-heading">
                    <span><strong>${elemento.nombre}</strong><br><small>${elemento.ancho.toFixed(2)} × ${elemento.alto.toFixed(2)} m · ${elemento.forma}</small></span>
                    <button type="button" class="decoration-remove-button" data-remove-decoration="${elemento.id}" aria-label="Eliminar ${escaparHTML(elemento.nombre)}">Eliminar</button>
                </div>
                <details class="decoration-notes" ${decoracionSeleccionada === elemento.id ? "open" : ""}>
                    <summary>Notas y características</summary>
                    <div class="decoration-notes-fields">
                        <label class="decoration-color-field">Color
                            <span class="decoration-color-row">
                                <input type="text" maxlength="7" pattern="#[0-9A-Fa-f]{6}" value="${escaparHTML(elemento.color || "#2563eb")}" data-decoration-field="color" data-decoration-id="${elemento.id}" aria-label="Código de color HEX">
                                <input type="color" value="${/^#[0-9a-f]{6}$/i.test(elemento.color) ? elemento.color : "#2563eb"}" data-decoration-color-picker="${elemento.id}" aria-label="Paleta de color">
                                <span class="decoration-color-swatch" data-decoration-swatch="${elemento.id}" style="--decoration-color:${/^#[0-9a-f]{6}$/i.test(elemento.color) ? elemento.color : "#2563eb"}"></span>
                            </span>
                        </label>
                        <label>Potencia
                            <input type="text" maxlength="40" value="${escaparHTML(elemento.potencia || "")}" data-decoration-field="potencia" data-decoration-id="${elemento.id}" placeholder="Ej.: 800 W">
                        </label>
                        <label>Fecha de compra
                            <input type="date" value="${escaparHTML(elemento.fechaCompra || "")}" data-decoration-field="fechaCompra" data-decoration-id="${elemento.id}">
                        </label>
                        <label>Proveedor / tienda
                            <input type="text" maxlength="160" value="${escaparHTML(elemento.tienda || "")}" data-decoration-field="tienda" data-decoration-id="${elemento.id}" placeholder="Ej.: tienda local">
                        </label>
                        <label>Tara / peso
                            <input type="text" maxlength="40" value="${escaparHTML(elemento.tara || "")}" data-decoration-field="tara" data-decoration-id="${elemento.id}" placeholder="Ej.: 35 kg">
                        </label>
                        <label class="decoration-notes-full">Notas
                            <textarea rows="3" maxlength="500" data-decoration-field="notas" data-decoration-id="${elemento.id}" placeholder="Marca, modelo, consumo, garantía…">${escaparHTML(elemento.notas || "")}</textarea>
                        </label>
                        <button type="button" class="btn-secundario decoration-save-notes" data-save-decoration="${elemento.id}">Guardar características</button>
                    </div>
                </details>
            </div>
        `).join("")
        : "<p class=\"opening-help\">No hay elementos decorativos en el plano.</p>";
}

function dibujarElementosDecoracion(){
    if(!transformacionPlano)
        return;
    elementosDecoracion.forEach(elemento => {
        const esquina = {
            x: (elemento.x - transformacionPlano.minX) *
                transformacionPlano.escala + 80 +
                transformacionPlano.desplazamientoX,
            y: 620 - (elemento.y - transformacionPlano.minY) *
                transformacionPlano.escala +
                transformacionPlano.desplazamientoY
        };
        const opuesta = {
            x: (elemento.x + elemento.ancho - transformacionPlano.minX) *
                transformacionPlano.escala + 80 +
                transformacionPlano.desplazamientoX,
            y: 620 - (elemento.y + elemento.alto - transformacionPlano.minY) *
                transformacionPlano.escala +
                transformacionPlano.desplazamientoY
        };
        const anchoSvg = Math.abs(opuesta.x - esquina.x);
        const altoSvg = Math.abs(esquina.y - opuesta.y);
        let figura;
        if(elemento.forma === "libre" && Array.isArray(elemento.puntos) &&
            elemento.puntos.length >= 3){
            figura = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
            const puntosSvg = elemento.puntos.map(punto =>
                `${esquina.x + punto.x * anchoSvg},${opuesta.y + punto.y * altoSvg}`
            ).join(" ");
            figura.setAttribute("points", puntosSvg);
        }else if(elemento.forma === "ovalado" || elemento.forma === "redondo"){
            figura = document.createElementNS("http://www.w3.org/2000/svg", "ellipse");
            figura.setAttribute("cx", String(esquina.x + anchoSvg / 2));
            figura.setAttribute("cy", String((esquina.y + opuesta.y) / 2));
            figura.setAttribute("rx", String(anchoSvg / 2));
            figura.setAttribute("ry", String(altoSvg / 2));
        }else if(["triangular", "trapezoidal", "pentagonal", "libre"].includes(elemento.forma)){
            figura = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
            const x1 = esquina.x;
            const x2 = opuesta.x;
            const y1 = opuesta.y;
            const y2 = esquina.y;
            let puntos;
            if(elemento.forma === "triangular"){
                puntos = `${(x1 + x2) / 2},${y1} ${x2},${y2} ${x1},${y2}`;
            }else if(elemento.forma === "trapezoidal"){
                puntos = `${x1 + anchoSvg * 0.18},${y1} ${x2 - anchoSvg * 0.18},${y1} ${x2},${y2} ${x1},${y2}`;
            }else if(elemento.forma === "pentagonal"){
                puntos = `${x1 + anchoSvg * 0.25},${y1} ${x2 - anchoSvg * 0.25},${y1} ${x2},${y1 + altoSvg * 0.45} ${x2 - anchoSvg * 0.22},${y2} ${x1 + anchoSvg * 0.22},${y2} ${x1},${y1 + altoSvg * 0.45}`;
            }else{
                puntos = `${x1 + anchoSvg * 0.12},${y1} ${x2 - anchoSvg * 0.08},${y1 + altoSvg * 0.18} ${x2},${y2 - altoSvg * 0.18} ${x2 - anchoSvg * 0.25},${y2} ${x1},${y2 - altoSvg * 0.12}`;
            }
            figura.setAttribute("points", puntos);
        }else{
            figura = document.createElementNS("http://www.w3.org/2000/svg", "rect");
            figura.setAttribute("x", String(esquina.x));
            figura.setAttribute("y", String(opuesta.y));
            figura.setAttribute("width", String(anchoSvg));
            figura.setAttribute("height", String(altoSvg));
            figura.setAttribute("rx", "5");
        }
        const color = /^#[0-9a-f]{6}$/i.test(elemento.color)
            ? elemento.color
            : "#2563eb";
        figura.setAttribute("fill", `${color}38`);
        figura.setAttribute("stroke", color);
        figura.setAttribute("stroke-width",
            decoracionSeleccionada === elemento.id ? "4" : "2");
        const centroRotacionX = esquina.x + anchoSvg / 2;
        const centroRotacionY = (esquina.y + opuesta.y) / 2;
        figura.setAttribute(
            "transform",
            `rotate(${Number.isFinite(elemento.rotacion) ? elemento.rotacion : 0} ${centroRotacionX} ${centroRotacionY})`
        );
        figura.setAttribute("data-decoration-id", String(elemento.id));
        figura.style.cursor = seccionTrabajo === "decoracion" ? "move" : "default";
        figura.addEventListener("pointerdown", event => {
            if(seccionTrabajo !== "decoracion")
                return;
            event.stopPropagation();
            decoracionSeleccionada = elemento.id;
            dibujar();
            enfocarElementoDecoracionEnMenu(elemento.id);
            const punto = puntoSvgDesdeEvento(event);
            const mundo = {
                x: transformacionPlano.minX +
                    (punto.x - 80 - transformacionPlano.desplazamientoX) /
                        transformacionPlano.escala,
                y: transformacionPlano.minY +
                    (620 + transformacionPlano.desplazamientoY - punto.y) /
                        transformacionPlano.escala
            };
            arrastreDecoracion = {
                id: elemento.id,
                offsetX: mundo.x - elemento.x,
                offsetY: mundo.y - elemento.y,
                historico: false,
                pointerId: event.pointerId
            };
            if(svg.setPointerCapture)
                svg.setPointerCapture(event.pointerId);
        });
        svg.appendChild(figura);

        if(seccionTrabajo === "decoracion" && decoracionSeleccionada === elemento.id){
            const centroX = esquina.x + anchoSvg / 2;
            const centroSuperiorY = Math.min(esquina.y, opuesta.y) - 24;
            [
                { delta: -15, simbolo: "↶", x: centroX - 24 },
                { delta: 15, simbolo: "↷", x: centroX + 24 }
            ].forEach(control => {
                const grupo = document.createElementNS(
                    "http://www.w3.org/2000/svg",
                    "g"
                );
                grupo.setAttribute("data-decoration-rotation", String(elemento.id));
                grupo.setAttribute("data-decoration-rotation-delta", String(control.delta));
                grupo.style.cursor = "pointer";
                const fondo = document.createElementNS(
                    "http://www.w3.org/2000/svg",
                    "circle"
                );
                fondo.setAttribute("cx", String(control.x));
                fondo.setAttribute("cy", String(centroSuperiorY));
                fondo.setAttribute("r", "16");
                fondo.setAttribute("fill", "#fff");
                fondo.setAttribute("stroke", color);
                fondo.setAttribute("stroke-width", "2");
                const texto = document.createElementNS(
                    "http://www.w3.org/2000/svg",
                    "text"
                );
                texto.setAttribute("x", String(control.x));
                texto.setAttribute("y", String(centroSuperiorY + 5));
                texto.setAttribute("text-anchor", "middle");
                texto.setAttribute("font-size", "18");
                texto.setAttribute("font-weight", "800");
                texto.setAttribute("fill", color);
                texto.setAttribute("pointer-events", "none");
                texto.textContent = control.simbolo;
                grupo.appendChild(fondo);
                grupo.appendChild(texto);
                grupo.addEventListener("click", event => {
                    event.stopPropagation();
                    guardarEstado();
                    elemento.rotacion =
                        ((Number(elemento.rotacion) || 0) + control.delta) % 360;
                    dibujar();
                });
                svg.appendChild(grupo);
            });
        }

        const etiqueta = document.createElementNS("http://www.w3.org/2000/svg", "text");
        etiqueta.setAttribute("x", String(esquina.x + anchoSvg / 2));
        etiqueta.setAttribute("y", String((esquina.y + opuesta.y) / 2 + 4));
        etiqueta.setAttribute("text-anchor", "middle");
        etiqueta.setAttribute("font-size", "11");
        etiqueta.setAttribute("font-weight", "700");
        etiqueta.setAttribute("fill", "#1e3a8a");
        etiqueta.setAttribute("pointer-events", "none");
        etiqueta.textContent = elemento.nombre;
        svg.appendChild(etiqueta);
    });
}

function dibujar(){

    document.getElementById("btnEnfocarRecinto").hidden =
        !recintoSeleccionado || recintoEnfocado === recintoSeleccionado;
    document.querySelectorAll(".room-height-card").forEach(card => {
        card.classList.toggle("room-active",
            seccionTrabajo === "pintura" && card.dataset.roomId === recintoSeleccionado);
    });
    svg.querySelectorAll("defs clipPath[data-room-clip]").forEach(clip => clip.remove());
    svg.innerHTML =
        svg.querySelector("defs")
            .outerHTML;
    const escalaVisual = factorZoomVisual();
    const escalaTexto = factorZoomTexto();

    if(vertices.length < 2){
        dibujarCuadriculaVacia();
        return;
    }

    const minX =
        Math.min(
            ...vertices.map(v => v.x)
        );

    const maxX =
        Math.max(
            ...vertices.map(v => v.x)
        );

    const minY =
        Math.min(
            ...vertices.map(v => v.y)
        );

    const maxY =
        Math.max(
            ...vertices.map(v => v.y)
        );

    const ancho =
        Math.max(
            maxX - minX,
            1
        );

    const alto =
        Math.max(
            maxY - minY,
            1
        );

    const escalaBase =
        Math.min(
            700 / ancho,
            500 / alto
        );
    const escala = escalaBase * zoomPlano;
    transformacionPlano = {
        minX,
        minY,
        escala,
        desplazamientoX: desplazamientoPlano.x,
        desplazamientoY: desplazamientoPlano.y
    };
    dibujarCuadriculaPlano(
        minX,
        minY,
        escala,
        desplazamientoPlano.x,
        desplazamientoPlano.y
    );

    function conv(v){

        return {

            x:
                (v.x - minX)
                * escala + 80 + desplazamientoPlano.x,

            y:
                620 -
                (
                    (v.y - minY)
                    * escala
                ) + desplazamientoPlano.y
        };
    }

    const areasVisibles = areas;
    const tramosVisibles = segmentos.map((segmento, indice) => ({
            segmento, indice,
            inicio: vertices[segmento.desde],
            fin: vertices[segmento.hasta],
            desde: 0,
            hasta: 1
        }));
    const verticesVisibles = vertices;
	
	areasVisibles.forEach(area => {

		const puntos = area.vertices
			.map(id => {

				const p =
					conv(vertices[id]);

				return `${p.x},${p.y}`;

			})
			.join(" ");

		const poligono =
			document.createElementNS(
				"http://www.w3.org/2000/svg",
				"polygon"
			);

		poligono.setAttribute(
			"points",
			puntos
		);

		poligono.setAttribute(
			"fill",
			area.id === recintoSeleccionado ? "#dbeafe" : "#edf4fc"
		);

		poligono.setAttribute(
			"stroke",
			area.id === recintoSeleccionado ? "#60a5fa" : "none"
		);
        poligono.setAttribute(
            "stroke-width",
            area.id === recintoSeleccionado ? "2" : "0"
        );
        poligono.setAttribute("data-room-id", area.id);
        poligono.setAttribute(
            "pointer-events",
            zonaTechoEnEdicion ? "none" : "visiblePainted"
        );
        if(!zonaTechoEnEdicion){
            poligono.style.cursor = "pointer";
            poligono.addEventListener("click", event => {
                event.stopPropagation();
                seleccionarRecinto(area.id);
            });
            poligono.addEventListener("dblclick", event => {
                event.preventDefault();
                event.stopPropagation();
                enfocarRecinto(area.id);
            });
        }

		svg.appendChild(poligono);

        if(capaVisible("techos")) area.ceilingSteps.forEach(zona => {
            const puntosZona = zona.vertices
                .map(punto => {
                    const p = conv(punto);
                    return `${p.x},${p.y}`;
                })
                .join(" ");
            const poligonoZona =
                document.createElementNS(
                    "http://www.w3.org/2000/svg",
                    "polygon"
                );
            poligonoZona.setAttribute("points", puntosZona);
            poligonoZona.setAttribute("fill", "rgba(245,158,11,0.12)");
            poligonoZona.setAttribute("stroke", "#d97706");
            poligonoZona.setAttribute("stroke-width", 2 * escalaVisual);
            poligonoZona.setAttribute("stroke-dasharray", "8 6");
            poligonoZona.setAttribute("pointer-events", "none");
            poligonoZona.setAttribute("data-plan-ceiling-zone", "");
            svg.appendChild(poligonoZona);

            const centroZona = conv(centroideDePuntos(zona.vertices));
            const etiquetaZona = document.createElementNS(
                "http://www.w3.org/2000/svg",
                "text"
            );
            etiquetaZona.setAttribute("x", centroZona.x);
            etiquetaZona.setAttribute("y", centroZona.y + 24 * escalaVisual);
            etiquetaZona.setAttribute("text-anchor", "middle");
            etiquetaZona.setAttribute("font-size", 13 * escalaTexto);
            etiquetaZona.setAttribute("font-weight", "700");
            etiquetaZona.setAttribute("fill", "#b45309");
            etiquetaZona.setAttribute("pointer-events", "none");
            etiquetaZona.textContent = `Techo ${zona.height.toFixed(2)} m`;
            svg.appendChild(etiquetaZona);
        });
	});
	
	if(capaVisible("superficies")) areasVisibles.forEach(area => {

        const centroGeometrico = centroidePoligono(area.vertices);

		const centro =
			conv({
				x: centroGeometrico.x,
				y: centroGeometrico.y
			});

		const textoArea =
			document.createElementNS(
				"http://www.w3.org/2000/svg",
				"text"
			);

		textoArea.setAttribute(
			"x",
			centro.x
		);

		textoArea.setAttribute(
			"y",
			centro.y
		);

		textoArea.setAttribute(
			"text-anchor",
			"middle"
		);

		textoArea.setAttribute("font-size", 16 * escalaTexto);

		textoArea.setAttribute(
			"font-weight",
			"bold"
		);

        textoArea.setAttribute("stroke", "#fff");
        textoArea.setAttribute("stroke-width", 4 * escalaTexto);
        textoArea.setAttribute("paint-order", "stroke");
        textoArea.setAttribute(
            "pointer-events",
            zonaTechoEnEdicion ? "none" : "all"
        );
        textoArea.setAttribute("data-room-id", area.id);
        textoArea.setAttribute("role", "button");
        textoArea.setAttribute("tabindex", zonaTechoEnEdicion ? "-1" : "0");
        textoArea.setAttribute(
            "aria-label",
            `Abrir detalles del recinto ${areas.indexOf(area) + 1}, ${area.area.toFixed(2)} metros cuadrados`
        );
        textoArea.setAttribute(
            "fill",
            area.id === recintoSeleccionado ? "#1d4ed8" : "#344256"
        );
        if(!zonaTechoEnEdicion){
            textoArea.style.cursor = "pointer";
            textoArea.addEventListener("click", event => {
                event.stopPropagation();
                seleccionarRecinto(area.id);
            });
            textoArea.addEventListener("dblclick", event => {
                event.preventDefault();
                event.stopPropagation();
                enfocarRecinto(area.id);
            });
            textoArea.addEventListener("keydown", event => {
                if(event.key !== "Enter" && event.key !== " ")
                    return;
                event.preventDefault();
                event.stopPropagation();
                seleccionarRecinto(area.id);
            });
        }

		textoArea.textContent =
			area.area.toFixed(2) +
			" m²";

		svg.appendChild(textoArea);

	});

    tramosVisibles.forEach(({ segmento: s, indice, inicio, fin, desde, hasta }, tramoVisibleIndice) => {

        const a = conv(inicio);
        const b = conv(fin);

        const color = indice === segmentoSeleccionado
            ? "#7c3aed"
            : s.apertura && s.apertura.tipo === "ventana"
                ? "#0284c7"
                : "#29384a";
        const grosor = indice === segmentoSeleccionado ? 5 : 3.5;

        const parcial = desde > 1e-8 || hasta < 1 - 1e-8;
        const cantidadAntes = svg.children.length;
        if(!s.apertura){
            crearLineaPlano(
                a.x, a.y, b.x, b.y, color, grosor,
                undefined, escalaVisual
            );
        }else if(!capaVisible("aberturas")){
            dibujarTapasAbertura(a, b, color, grosor);
        }else if(s.apertura.tipo === "puerta"){
            dibujarPuertaEnPlano(s, conv(vertices[s.desde]), conv(vertices[s.hasta]), color, grosor);
        }else{
            dibujarVentanaEnPlano(s, conv(vertices[s.desde]), conv(vertices[s.hasta]), color);
        }
        if(s.apertura && parcial && capaVisible("aberturas")){
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const largo = Math.hypot(dx, dy);
            const nx = -dy / largo * 2000;
            const ny = dx / largo * 2000;
            const clip = document.createElementNS("http://www.w3.org/2000/svg", "clipPath");
            const clipId = `clip-tramo-${tramoVisibleIndice}`;
            clip.setAttribute("id", clipId);
            clip.setAttribute("data-room-clip", "");
            clip.setAttribute("clipPathUnits", "userSpaceOnUse");
            const poligono = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
            poligono.setAttribute("points", [
                `${a.x + nx},${a.y + ny}`, `${b.x + nx},${b.y + ny}`,
                `${b.x - nx},${b.y - ny}`, `${a.x - nx},${a.y - ny}`
            ].join(" "));
            clip.appendChild(poligono);
            svg.querySelector("defs").appendChild(clip);
            const grupo = document.createElementNS("http://www.w3.org/2000/svg", "g");
            grupo.setAttribute("clip-path", `url(#${clipId})`);
            while(svg.children.length > cantidadAntes)
                grupo.appendChild(svg.children[cantidadAntes]);
            svg.appendChild(grupo);
        }
        if(!capaVisible("cotas"))
            return;
		
		const dx = b.x - a.x;
		const dy = b.y - a.y;

		const longitudPx =
			Math.sqrt(
				dx * dx +
				dy * dy
			);

		if(longitudPx === 0)
			return;
		
		const nx = -dy / longitudPx;
		const ny = dx / longitudPx;
        const interior = ladoInteriorSegmento(s);
        const productoInterior =
            nx * interior.x - ny * interior.y;
		let ladoCota = productoInterior > 0 ? -1 : 1;
		if(
		    s.apertura &&
		    s.apertura.tipo === "puerta" &&
		    s.apertura.modelo !== "arco"
		){
		    const ladoApertura = ladoAperturaPuerta(s);
		    const productoApertura =
		        nx * ladoApertura.x + ny * ladoApertura.y;
		    if(Math.abs(productoApertura) > 0.1)
		        ladoCota = productoApertura > 0 ? -1 : 1;
		}
		const offset = ladoCota * 32 * escalaVisual;

		const ax = a.x + nx * offset;
		const ay = a.y + ny * offset;

		const bx = b.x + nx * offset;
		const by = b.y + ny * offset;
		
        crearLineaPlano(
            a.x + nx * 5 * escalaVisual, a.y + ny * 5 * escalaVisual,
            ax + nx * 3 * escalaVisual, ay + ny * 3 * escalaVisual,
            "#a3afbf", 0.8, undefined, escalaVisual
        );
        crearLineaPlano(
            b.x + nx * 5 * escalaVisual, b.y + ny * 5 * escalaVisual,
            bx + nx * 3 * escalaVisual, by + ny * 3 * escalaVisual,
            "#a3afbf", 0.8, undefined, escalaVisual
        );
        crearLineaPlano(
            ax, ay, bx, by, "#718096", 1,
            undefined, escalaVisual
        );
		
		const texto =
			document.createElementNS(
				"http://www.w3.org/2000/svg",
				"text"
			);

		texto.setAttribute(
			"x",
			(ax + bx) / 2
		);

		texto.setAttribute(
			"y",
			(ay + by) / 2 - 5 * escalaVisual
		);

		texto.setAttribute(
			"text-anchor",
			"middle"
		);

		texto.setAttribute(
			"font-size",
			11 * escalaTexto
		);

		texto.setAttribute(
			"font-family",
			"Arial"
		);

		texto.setAttribute(
			"fill",
			"#475569"
		);
        texto.setAttribute("font-weight", "600");
        texto.setAttribute("stroke", "#fff");
        texto.setAttribute("stroke-width", 4 * escalaTexto);
        texto.setAttribute("paint-order", "stroke");
        texto.setAttribute("pointer-events", "none");
        texto.setAttribute("data-plan-dimension", "");

		texto.textContent =
			distanciaPuntos(inicio, fin).toFixed(2) + " m";

		svg.appendChild(texto);
		
		marca(ax,ay,nx,ny,escalaVisual);
		marca(bx,by,nx,ny,escalaVisual);
    });

    if(capaVisible("paredes") || paredResaltada){
        const recintosParedes = seccionTrabajo === "pintura" && recintoSeleccionado
            ? areasVisibles.filter(area => area.id === recintoSeleccionado ||
                (paredResaltada && area.id === paredResaltada.roomId))
            : areasVisibles;
        recintosParedes.forEach(recinto => {
            const puntos = puntosDelRecinto(recinto);
            (recinto.paintWalls || []).forEach((pared, indice) => {
                const resaltada = paredResaltada &&
                    paredResaltada.roomId === recinto.id &&
                    paredResaltada.key === pared.key;
                if(!capaVisible("paredes") && !resaltada)
                    return;
                const medio = {
                    x: (pared.start.x + pared.end.x) / 2,
                    y: (pared.start.y + pared.end.y) / 2
                };
                const interior = puntoInteriorEnArista(puntos, pared.start, pared.end);
                if(!interior)
                    return;
                const dx = interior.x - medio.x;
                const dy = interior.y - medio.y;
                const longitud = Math.hypot(dx, dy);
                if(!longitud)
                    return;
                const posicion = conv(medio);
                const inicioPared = conv(pared.start);
                const finPared = conv(pared.end);
                if(resaltada){
                    const lineaPared = crearLineaPlano(
                        inicioPared.x, inicioPared.y, finPared.x, finPared.y,
                        "#f59e0b", 6, undefined, escalaVisual
                    );
                    lineaPared.setAttribute("data-highlighted-wall", pared.key);
                }
                const etiquetaX = posicion.x + dx / longitud * 28 * escalaVisual;
                const etiquetaY = posicion.y - dy / longitud * 28 * escalaVisual;
                const enlace = crearLineaPlano(
                    posicion.x, posicion.y, etiquetaX, etiquetaY,
                    resaltada ? "#b45309" : "#64748b", 1.5, undefined, escalaVisual
                );
                enlace.setAttribute("data-paint-wall-link", pared.key);
                const ancla = document.createElementNS("http://www.w3.org/2000/svg", "circle");
                ancla.setAttribute("cx", posicion.x);
                ancla.setAttribute("cy", posicion.y);
                ancla.setAttribute("r", 2.5 * escalaVisual);
                ancla.setAttribute("fill", resaltada ? "#b45309" : "#475569");
                ancla.setAttribute("pointer-events", "none");
                svg.appendChild(ancla);
                const etiqueta = document.createElementNS("http://www.w3.org/2000/svg", "text");
                etiqueta.setAttribute("x", etiquetaX);
                etiqueta.setAttribute("y", etiquetaY);
                etiqueta.setAttribute("text-anchor", "middle");
                etiqueta.setAttribute("dominant-baseline", "middle");
                etiqueta.setAttribute("font-size", 13 * escalaTexto);
                etiqueta.setAttribute("font-weight", "700");
                etiqueta.setAttribute("fill", resaltada ? "#b45309" : pared.selected ? "#1d4ed8" : "#64748b");
                etiqueta.setAttribute("stroke", "#fff");
                etiqueta.setAttribute("stroke-width", 5 * escalaTexto);
                etiqueta.setAttribute("paint-order", "stroke");
                etiqueta.setAttribute("pointer-events", "none");
                etiqueta.setAttribute("data-paint-wall-label", String(indice + 1));
                etiqueta.textContent = seccionTrabajo === "plano" || recintosParedes.length > 1
                    ? `R${areas.indexOf(recinto) + 1}·P${indice + 1}`
                    : `P${indice + 1}`;
                svg.appendChild(etiqueta);
            });
        });
    }

	if(previsualizacionDimension && seccionTrabajo === "recintos"){
		const preview = previsualizacionDimension;
		preview.segmentosAfectados.forEach(tramo => {
            const segmento = segmentos[tramo.indice];
            const inicio = preview.verticesNuevos[segmento.desde];
            const fin = preview.verticesNuevos[segmento.hasta];
            const visibles = tramosVisibles.filter(visible => visible.indice === tramo.indice);
            visibles.forEach(visible => {
                const a = conv({
                    x: inicio.x + (fin.x - inicio.x) * visible.desde,
                    y: inicio.y + (fin.y - inicio.y) * visible.desde
                });
                const b = conv({
                    x: inicio.x + (fin.x - inicio.x) * visible.hasta,
                    y: inicio.y + (fin.y - inicio.y) * visible.hasta
                });
                const linea = document.createElementNS(
                    "http://www.w3.org/2000/svg",
                    "line"
                );
                linea.setAttribute("x1", a.x);
                linea.setAttribute("y1", a.y);
                linea.setAttribute("x2", b.x);
                linea.setAttribute("y2", b.y);
                linea.setAttribute("stroke", "#16a34a");
                linea.setAttribute("stroke-width", 4 * escalaVisual);
                linea.setAttribute(
                    "stroke-dasharray",
                    `${7 * escalaVisual} ${5 * escalaVisual}`
                );
                linea.setAttribute("pointer-events", "none");
                svg.appendChild(linea);
            });
		});
        preview.verticesMovidos.forEach(id => {
            const puntoPreview = conv(preview.verticesNuevos[id]);
            const marcaPreview = document.createElementNS(
                "http://www.w3.org/2000/svg", "circle"
            );
            marcaPreview.setAttribute("cx", puntoPreview.x);
            marcaPreview.setAttribute("cy", puntoPreview.y);
            marcaPreview.setAttribute("r", 7 * escalaVisual);
            marcaPreview.setAttribute("fill", "#16a34a");
            marcaPreview.setAttribute("stroke", "#fff");
            marcaPreview.setAttribute("stroke-width", 2 * escalaVisual);
            marcaPreview.setAttribute("pointer-events", "none");
            marcaPreview.setAttribute("data-dimension-preview-vertex", String(id));
            svg.appendChild(marcaPreview);
        });
    }

    if(!zonaTechoEnEdicion) tramosVisibles.forEach(({ indice, inicio, fin }) => {
        const a = conv(inicio);
        const b = conv(fin);
        const objetivo = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "line"
        );
        objetivo.setAttribute("x1", a.x);
        objetivo.setAttribute("y1", a.y);
        objetivo.setAttribute("x2", b.x);
        objetivo.setAttribute("y2", b.y);
        objetivo.setAttribute("stroke", "transparent");
        objetivo.setAttribute("stroke-width", "16");
        objetivo.setAttribute("pointer-events", "stroke");
        objetivo.setAttribute("data-segment-index", indice);
        objetivo.setAttribute("aria-label", `Seleccionar tramo ${indice + 1}`);
        objetivo.style.cursor = "pointer";
        objetivo.addEventListener("click", event => {
            event.stopPropagation();
            if(Date.now() < suppressAberturaClickHasta)
                return;
            setTimeout(() => {
                if(Date.now() < suppressAberturaClickHasta)
                    return;
                seleccionarSegmento(indice, false);
            }, 180);
        });
        objetivo.addEventListener("dblclick", event => {
            event.preventDefault();
            event.stopPropagation();
            suppressAberturaClickHasta = Date.now() + 600;
            editarAberturaDesdePlano(indice);
        });
        svg.appendChild(objetivo);
    });

    const centrosMarcadores = [];
    if(capaVisible("instalaciones")) elementosPlano.forEach(elemento => {
        const indiceTramoPlanoDeElemento = segmentos.findIndex(tramo =>
            (tramo.desde === elemento.desde && tramo.hasta === elemento.hasta) ||
            (tramo.desde === elemento.hasta && tramo.hasta === elemento.desde)
        );
        if(indiceTramoPlanoDeElemento < 0)
            return;
        const segmento = segmentos[indiceTramoPlanoDeElemento];
        if(!segmento)
            return;
        const inicio = vertices[segmento.desde];
        const fin = vertices[segmento.hasta];
        const fraccion = elemento.posicion;
        const a = conv(inicio);
        const b = conv(fin);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const longitud = Math.hypot(dx, dy) || 1;
        const recinto = elemento.roomId
            ? areas.find(area => area.id === elemento.roomId)
            : null;
        const interior = recinto
            ? direccionInteriorTramo(segmento, recinto)
            : {
                x: -dy / longitud,
                y: dx / longitud
            };
        const anclaX = a.x + dx * fraccion;
        const anclaY = a.y + dy * fraccion;
            const distanciaBase = 30 * escalaVisual;
            const separacionMinima = 23 * escalaVisual;
            const anguloInterior = Math.atan2(-interior.y, interior.x);
            const desplazamientosAngulo = [
                0,
                Math.PI / 4,
                -Math.PI / 4,
                Math.PI / 2,
                -Math.PI / 2,
                3 * Math.PI / 4,
                -3 * Math.PI / 4,
                Math.PI
            ];
            let posicionMarcador = null;
            for(let anillo = 0; anillo < 12 && !posicionMarcador; anillo++){
                const radio = distanciaBase + anillo * 16 * escalaVisual;
                for(const desplazamientoAngulo of desplazamientosAngulo){
                    const angulo = anguloInterior + desplazamientoAngulo;
                    const candidato = {
                        x: anclaX + Math.cos(angulo) * radio,
                        y: anclaY + Math.sin(angulo) * radio
                    };
                    if(centrosMarcadores.every(centro =>
                        Math.hypot(
                            centro.x - candidato.x,
                            centro.y - candidato.y
                        ) >= separacionMinima
                    )){
                        posicionMarcador = candidato;
                        break;
                    }
                }
        }
            const centro = posicionMarcador || {
                x: anclaX + interior.x * distanciaBase,
                y: anclaY - interior.y * distanciaBase
            };
            const centroX = centro.x;
            const centroY = centro.y;
            centrosMarcadores.push(centro);
            const lineaAnclaje = crearLineaPlano(
                anclaX,
                anclaY,
                centroX,
                centroY,
                "#64748b",
                1.5,
                undefined,
                escalaVisual
            );
            lineaAnclaje.setAttribute("data-plan-installation-link", String(elemento.id));
        const ancla = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        ancla.setAttribute("cx", anclaX);
        ancla.setAttribute("cy", anclaY);
        ancla.setAttribute("r", 3 * escalaVisual);
        ancla.setAttribute("fill", colorElementoPlano(elemento.tipo));
        ancla.setAttribute("stroke", "#fff");
        ancla.setAttribute("stroke-width", escalaVisual);
        ancla.setAttribute("pointer-events", "none");
        ancla.setAttribute("data-plan-installation-anchor", String(elemento.id));
        svg.appendChild(ancla);
        const circulo = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "circle"
        );
        circulo.setAttribute("cx", centroX);
        circulo.setAttribute("cy", centroY);
        circulo.setAttribute("r", 9 * escalaVisual);
        circulo.setAttribute("fill", colorElementoPlano(elemento.tipo));
        circulo.setAttribute("stroke", "#fff");
        circulo.setAttribute(
            "stroke-width",
            elementoPlanoResaltado === elemento.id
                ? 7 * escalaVisual
                : 2 * escalaVisual
        );
        circulo.setAttribute("pointer-events", "all");
        circulo.setAttribute("data-plan-installation", String(elemento.id));
        circulo.style.cursor = "pointer";
        circulo.addEventListener("click", event => {
            event.stopPropagation();
            elementoPlanoResaltado = elemento.id;
            dibujar();
        });
        circulo.addEventListener("dblclick", event => {
            event.preventDefault();
            event.stopPropagation();
            seleccionarSeccionTrabajo("recintos");
            editarElementoPlano(elemento.id);
        });
        svg.appendChild(circulo);

        const etiqueta = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "text"
        );
        etiqueta.setAttribute("x", centroX);
        etiqueta.setAttribute("y", centroY + 3.5 * escalaVisual);
        etiqueta.setAttribute("text-anchor", "middle");
        etiqueta.setAttribute("font-size", 9 * escalaTexto);
        etiqueta.setAttribute("font-weight", "700");
        etiqueta.setAttribute("fill", "#fff");
        etiqueta.setAttribute("pointer-events", "none");
        etiqueta.textContent = abreviaturaElementoPlano(elemento.tipo);
        svg.appendChild(etiqueta);
    });

    if(zonaTechoEnEdicion && zonaTechoEnEdicion.points.length){
        const puntosPreview = [...zonaTechoEnEdicion.points];
        if(zonaTechoEnEdicion.closed){
            puntosPreview.push(puntosPreview[0]);
        }
        const seleccionados = puntosPreview
            .map(punto => conv(punto));
        if(seleccionados.length > 1){
            const lineaZona = document.createElementNS(
                "http://www.w3.org/2000/svg",
                "polyline"
            );
            lineaZona.setAttribute(
                "points",
                seleccionados.map(p => `${p.x},${p.y}`).join(" ")
            );
            lineaZona.setAttribute("fill", "none");
            lineaZona.setAttribute("stroke", "#d97706");
            lineaZona.setAttribute("stroke-width", 3 * escalaVisual);
            lineaZona.setAttribute(
                "stroke-dasharray",
                `${8 * escalaVisual} ${6 * escalaVisual}`
            );
            lineaZona.setAttribute("pointer-events", "none");
            svg.appendChild(lineaZona);
        }
        zonaTechoEnEdicion.points.forEach((punto, indice) => {
            const posicion = conv(punto);
            const marca = document.createElementNS("http://www.w3.org/2000/svg", "circle");
            marca.setAttribute("cx", posicion.x);
            marca.setAttribute("cy", posicion.y);
            marca.setAttribute("r", (indice === zonaTechoEnEdicion.points.length - 1 ? 6 : 4) * escalaVisual);
            marca.setAttribute("fill", indice === zonaTechoEnEdicion.points.length - 1 ? "#b45309" : "#f59e0b");
            marca.setAttribute("stroke", "#fff");
            marca.setAttribute("stroke-width", 2 * escalaVisual);
            marca.setAttribute("pointer-events", "none");
            marca.setAttribute("data-ceiling-point", String(indice + 1));
            svg.appendChild(marca);
            if(indice === 0)
                return;
            const anterior = conv(zonaTechoEnEdicion.points[indice - 1]);
            const texto = document.createElementNS("http://www.w3.org/2000/svg", "text");
            texto.setAttribute("x", (anterior.x + posicion.x) / 2);
            texto.setAttribute("y", (anterior.y + posicion.y) / 2 - 7 * escalaVisual);
            texto.setAttribute("text-anchor", "middle");
            texto.setAttribute("font-size", 12 * escalaTexto);
            texto.setAttribute("fill", "#92400e");
            texto.setAttribute("stroke", "#fff");
            texto.setAttribute("stroke-width", 4 * escalaTexto);
            texto.setAttribute("paint-order", "stroke");
            texto.setAttribute("pointer-events", "none");
            texto.textContent = `${distanciaPuntos(zonaTechoEnEdicion.points[indice - 1], punto).toFixed(2)} m`;
            svg.appendChild(texto);
        });
    }

    dibujarElementosDecoracion();

    if(seccionTrabajo === "recintos" && !zonaTechoEnEdicion &&
        Number.isInteger(segmentoSeleccionado) && segmentos[segmentoSeleccionado]){
        const segmento = segmentos[segmentoSeleccionado];
        [
            { id: segmento.desde, texto: "Inicio" },
            { id: segmento.hasta, texto: "Final" }
        ].forEach(extremo => {
            const punto = conv(vertices[extremo.id]);
            const etiqueta = document.createElementNS(
                "http://www.w3.org/2000/svg", "text"
            );
            etiqueta.setAttribute("x", punto.x + 12 * escalaVisual);
            etiqueta.setAttribute("y", punto.y - 12 * escalaVisual);
            etiqueta.setAttribute("font-size", 12 * escalaTexto);
            etiqueta.setAttribute("font-weight", "700");
            etiqueta.setAttribute("fill", "#1d4ed8");
            etiqueta.setAttribute("stroke", "#fff");
            etiqueta.setAttribute("stroke-width", 3 * escalaVisual);
            etiqueta.setAttribute("paint-order", "stroke");
            etiqueta.setAttribute("pointer-events", "none");
            etiqueta.setAttribute("data-installation-endpoint", extremo.texto);
            etiqueta.textContent = `${extremo.texto} V${extremo.id + 1} (ID ${extremo.id})`;
            svg.appendChild(etiqueta);
        });
    }
	
	if(capaVisible("vertices")){
		verticesVisibles.forEach(v => {

			const p = conv(v);

			const circulo =
				document.createElementNS(
					"http://www.w3.org/2000/svg",
					"circle"
				);

			circulo.setAttribute(
				"cx",
				p.x
			);

			circulo.setAttribute(
				"cy",
				p.y
			);
            circulo.setAttribute("data-plan-vertex", String(v.id));

			circulo.setAttribute(
				"r",
				(v.id === verticeActivo ? 5.5 : 4) * escalaVisual
			);
	
			circulo.setAttribute(
				"fill",
				zonaTechoEnEdicion &&
                zonaTechoEnEdicion.points.some(punto => punto.id === v.id)
                    ? "#d97706"
                    : v.id === verticeActivo
                        ? "#dc2626"
                        : "#2563eb"
			);

			circulo.style.cursor =
				seccionTrabajo === "plano" ? "default" : "pointer";
            if(seccionTrabajo === "plano")
                circulo.setAttribute("pointer-events", "none");
				
			circulo.addEventListener(
				"click",
				event => {

                    if(zonaTechoEnEdicion){
                        event.stopPropagation();
                        if(zonaTechoEnEdicion.closed){
                            mensajeZonaTecho = "El contorno ya está cerrado.";
                            actualizarAlturas();
                            return;
                        }
                        const recinto = areas.find(area =>
                            area.id === zonaTechoEnEdicion.areaId
                        );
                        if(!recinto || !recinto.vertices.includes(v.id)){
                            mensajeZonaTecho =
                                "Elige vértices que pertenezcan al recinto seleccionado.";
                            actualizarAlturas();
                            return;
                        }
                        if(
                            zonaTechoEnEdicion.points.length >= 3 &&
                            zonaTechoEnEdicion.points[0].id === v.id
                        ){
                            cerrarContornoZonaTecho();
                            return;
                        }
                        if(zonaTechoEnEdicion.points.some(punto =>
                            punto.id === v.id
                        )){
                            return;
                        }

                        const ultimo = zonaTechoEnEdicion.points[
                            zonaTechoEnEdicion.points.length - 1
                        ];
                        if(ultimo && !segmentoDentroDePoligono(
                            ultimo, v, puntosDelRecinto(recinto)
                        )){
                            mensajeZonaTecho = "El tramo debe permanecer dentro del recinto.";
                            actualizarAlturas();
                            return;
                        }
                        zonaTechoEnEdicion.points.push({
                            id: v.id,
                            x: v.x,
                            y: v.y
                        });
                        mensajeZonaTecho = "";
                        actualizar();
                        return;
                    }

					if(
						v.id === verticeActivo
					){
						return;
					}

					if(seccionTrabajo === "dibujar" && modoCerrar){

						conectarVertices(
							verticeActivo,
							v.id
						);

						return;
					}

					verticeActivo =
						v.id;

					actualizar();
					
                    if(seccionTrabajo === "dibujar")
					    document.getElementById("longitud").focus();
				}
			);

			svg.appendChild(circulo);

		});
	}

    dibujarEscalaGrafica(escala);
}

function dibujarEscalaGrafica(escala){

    const metros = pasoCuadricula(escala, 90);
    const ancho = metros * escala;
    const x = 24;
    const y = 677;
    crearLineaPlano(x, y, x + ancho, y, "#475569", 2.5);
    crearLineaPlano(x, y - 6, x, y + 6, "#475569", 1.5);
    crearLineaPlano(x + ancho, y - 6, x + ancho, y + 6, "#475569", 1.5);

    const etiqueta = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "text"
    );
    etiqueta.setAttribute("x", x + ancho / 2);
    etiqueta.setAttribute("y", y - 9);
    etiqueta.setAttribute("text-anchor", "middle");
    etiqueta.setAttribute("font-size", "10");
    etiqueta.setAttribute("font-weight", "600");
    etiqueta.setAttribute("fill", "#475569");
    etiqueta.setAttribute("stroke", "#fff");
    etiqueta.setAttribute("stroke-width", "3");
    etiqueta.setAttribute("paint-order", "stroke");
    etiqueta.setAttribute("pointer-events", "none");
    etiqueta.textContent = `${metros} m`;
    svg.appendChild(etiqueta);
}

function marca(x,y,nx,ny,escala = 1){

    const l =
        document.createElementNS(
            "http://www.w3.org/2000/svg",
            "line"
        );

    l.setAttribute(
        "x1",
        x - nx * 8 * escala
    );

    l.setAttribute(
        "y1",
        y - ny * 8 * escala
    );

    l.setAttribute(
        "x2",
        x + nx * 8 * escala
    );

    l.setAttribute(
        "y2",
        y + ny * 8 * escala
    );

    l.setAttribute(
        "stroke",
        "#64748b"
    );
    l.setAttribute("stroke-width", escala);

    svg.appendChild(l);
}

function centroidePoligono(ids){

    let sumaCruces = 0;
    let x = 0;
    let y = 0;

    for(let i = 0; i < ids.length; i++){
        const a = vertices[ids[i]];
        const b = vertices[ids[(i + 1) % ids.length]];
        const cruz = a.x * b.y - b.x * a.y;

        sumaCruces += cruz;
        x += (a.x + b.x) * cruz;
        y += (a.y + b.y) * cruz;
    }

    if(Math.abs(sumaCruces) < 1e-10){
        return ids.reduce((centro, id) => ({
            x: centro.x + vertices[id].x / ids.length,
            y: centro.y + vertices[id].y / ids.length
        }), { x: 0, y: 0 });
    }

    return {
        x: x / (3 * sumaCruces),
        y: y / (3 * sumaCruces)
    };
}

function distanciaVertices(
    id1,
    id2
){

    const a = vertices[id1];
    const b = vertices[id2];

    return Math.sqrt(

        Math.pow(
            b.x - a.x,
            2
        )

        +

        Math.pow(
            b.y - a.y,
            2
        )

    );
}

function conectarVertices(
    origenId,
    destinoId
){

    if(
        origenId === destinoId
    ){
        return;
    }

    if(existeSegmento(origenId, destinoId)){
        modoCerrar = false;
        actualizarBotonCerrar();
        verticeActivo = destinoId;
        const recintosAntes = areas.length;
        actualizar();
        if(areas.length <= recintosAntes){
            alert(
                "Estos vértices ya están unidos; no se añadió otro tramo. " +
                "Revisa que el resto del contorno esté conectado."
            );
        }
        return;
    }

    guardarEstado();

    const longitud =
        distanciaVertices(
            origenId,
            destinoId
        );

    segmentos.push({

        desde: origenId,

        hasta: destinoId,

        dir: "AUTO",

        len: longitud

    });

	verticeActivo = destinoId;

	modoCerrar = false;
    actualizarBotonCerrar();

	actualizar();
}

function existeSegmento(id1, id2){

    return segmentos.some(s =>
        (s.desde === id1 && s.hasta === id2) ||
        (s.desde === id2 && s.hasta === id1)
    );
}

function buscarVertice(x,y){

    const margen = 0.0001;

    return vertices.find(v =>

        Math.abs(v.x - x) < margen &&
        Math.abs(v.y - y) < margen

    );

}

function normalizarCiclo(ciclo){

    const base = [...ciclo];

    if(
        base[0] ===
        base[base.length - 1]
    ){
        base.pop();
    }

    const rotaciones = [];

    for(
        let i = 0;
        i < base.length;
        i++
    ){

        const r = [
            ...base.slice(i),
            ...base.slice(0,i)
        ];

        rotaciones.push(
            r.join("-")
        );

    }

    const rev =
        [...base].reverse();

    for(
        let i = 0;
        i < rev.length;
        i++
    ){

        const r = [
            ...rev.slice(i),
            ...rev.slice(0,i)
        ];

        rotaciones.push(
            r.join("-")
        );

    }

    rotaciones.sort();

    return rotaciones[0];
}

function clavePuntoGeometrico(punto){

    const normalizar = valor =>
        (Math.abs(valor) < 0.0000005 ? 0 : valor).toFixed(6);

    return `${normalizar(punto.x)},${normalizar(punto.y)}`;
}

function normalizarContornoGeometrico(ids){

    if(!Array.isArray(ids) || ids.length < 3)
        return null;

    const puntos = ids.map(id => vertices[id]);
    if(puntos.some(punto => !punto))
        return null;

    let simplificado = [...puntos];
    let cambio = true;
    while(cambio && simplificado.length > 3){
        cambio = false;
        for(let i = 0; i < simplificado.length; i++){
            const anterior = simplificado[
                (i - 1 + simplificado.length) % simplificado.length
            ];
            const actual = simplificado[i];
            const siguiente = simplificado[(i + 1) % simplificado.length];
            const abx = actual.x - anterior.x;
            const aby = actual.y - anterior.y;
            const bcx = siguiente.x - actual.x;
            const bcy = siguiente.y - actual.y;
            const escala = Math.hypot(abx, aby) * Math.hypot(bcx, bcy);
            if(
                escala > 1e-12 &&
                Math.abs(abx * bcy - aby * bcx) <= escala * 1e-8 &&
                abx * bcx + aby * bcy >= -1e-10
            ){
                simplificado.splice(i, 1);
                cambio = true;
                break;
            }
        }
    }

    return normalizarCiclo(
        simplificado.map(clavePuntoGeometrico)
    );
}

function calcularAreaPoligono(
    ids
){

    return Math.abs(calcularAreaFirmada(ids));
}

function calcularAreaFirmada(ids){

    let suma = 0;

    for(
        let i = 0;
        i < ids.length;
        i++
    ){

        const a =
            vertices[
                ids[i]
            ];

        const b =
            vertices[
                ids[
                    (i + 1)
                    % ids.length
                ]
            ];

        suma +=
            a.x * b.y -
            b.x * a.y;
    }

    return suma / 2;
}

function areaDePuntos(puntos){

    let suma = 0;
    for(let i = 0; i < puntos.length; i++){
        const a = puntos[i];
        const b = puntos[(i + 1) % puntos.length];
        suma += a.x * b.y - b.x * a.y;
    }

    return Math.abs(suma / 2);
}

function puntosDelRecinto(recinto){

    return recinto.vertices.map(id => vertices[id]);
}

function centroideDePuntos(puntos){

    let sumaCruces = 0;
    let x = 0;
    let y = 0;

    for(let i = 0; i < puntos.length; i++){
        const a = puntos[i];
        const b = puntos[(i + 1) % puntos.length];
        const cruz = a.x * b.y - b.x * a.y;
        sumaCruces += cruz;
        x += (a.x + b.x) * cruz;
        y += (a.y + b.y) * cruz;
    }

    if(Math.abs(sumaCruces) < 1e-10){
        return puntos.reduce((centro, punto) => ({
            x: centro.x + punto.x / puntos.length,
            y: centro.y + punto.y / puntos.length
        }), { x: 0, y: 0 });
    }

    return {
        x: x / (3 * sumaCruces),
        y: y / (3 * sumaCruces)
    };
}

function normalizarZonasTecho(zonas){

    if(!Array.isArray(zonas))
        return [];

    return zonas.filter(zona =>
        zona &&
        Number.isFinite(zona.height) &&
        zona.height > 0 &&
        Array.isArray(zona.vertices) &&
        zona.vertices.length >= 3 &&
        zona.vertices.every(punto =>
            punto &&
            Number.isFinite(punto.x) &&
            Number.isFinite(punto.y)
        )
    );
}

function claveAristaRecinto(desde, hasta){

    return `${Math.min(desde, hasta)}:${Math.max(desde, hasta)}`;
}

function normalizarSeleccionPintura(seleccion){

    const paredes = seleccion && seleccion.walls &&
        typeof seleccion.walls === "object" &&
        !Array.isArray(seleccion.walls)
        ? { ...seleccion.walls }
        : {};
    return {
        ceiling: !seleccion || seleccion.ceiling !== false,
        walls: paredes
    };
}

function normalizarDetallesPintura(detalles){
    if(!detalles || typeof detalles !== "object" || Array.isArray(detalles))
        return {};
    const normalizados = {};
    Object.entries(detalles).forEach(([key, detalle]) => {
        if(!detalle || typeof detalle !== "object")
            return;
        normalizados[key] = {
            color: /^#[0-9a-f]{6}$/i.test(detalle.color)
                ? detalle.color.toUpperCase()
                : "",
            tienda: typeof detalle.tienda === "string"
                ? detalle.tienda.slice(0, 160)
                : "",
            fecha: typeof detalle.fecha === "string"
                ? detalle.fecha.slice(0, 10)
                : "",
            notas: typeof detalle.notas === "string"
                ? detalle.notas.slice(0, 500)
                : ""
        };
    });
    return normalizados;
}

function aristasContinuasMismaPared(primera, segunda){

    const dx1 = primera.b.x - primera.a.x;
    const dy1 = primera.b.y - primera.a.y;
    const dx2 = segunda.b.x - segunda.a.x;
    const dy2 = segunda.b.y - segunda.a.y;

    return dx1 * dx2 + dy1 * dy2 > 0 &&
        segmentosSobreMismaRecta(
            primera.a,
            primera.b,
            segunda.a,
            segunda.b
        );
}

function obtenerParedesRecinto(recinto){

    const aristas = recinto.vertices.map((desde, indice) => {
        const hasta = recinto.vertices[(indice + 1) % recinto.vertices.length];
        return {
            desde,
            hasta,
            key: claveAristaRecinto(desde, hasta),
            a: vertices[desde],
            b: vertices[hasta]
        };
    });
    if(aristas.length < 3 || aristas.some(arista => !arista.a || !arista.b))
        return [];

    let inicio = aristas.findIndex((arista, indice) =>
        !aristasContinuasMismaPared(
            aristas[(indice - 1 + aristas.length) % aristas.length],
            arista
        )
    );
    if(inicio < 0)
        inicio = 0;

    const ordenadas = aristas.slice(inicio).concat(aristas.slice(0, inicio));
    const grupos = [];
    ordenadas.forEach(arista => {
        const grupo = grupos[grupos.length - 1];
        if(!grupo || !aristasContinuasMismaPared(grupo[grupo.length - 1], arista))
            grupos.push([arista]);
        else
            grupo.push(arista);
    });

    return grupos.map(grupo => {
        const primera = grupo[0];
        const ultima = grupo[grupo.length - 1];
        const openings = segmentos
            .map((segmento, indice) => ({ segmento, indice }))
            .filter(({ segmento }) => {
                if(!segmento.apertura)
                    return false;
                const desde = vertices[segmento.desde];
                const hasta = vertices[segmento.hasta];
                return desde && hasta &&
                    solapamientoEnArista(primera.a, ultima.b, desde, hasta);
            })
            .map(({ indice }) => indice);

        return {
            key: [
                clavePuntoGeometrico(primera.a),
                clavePuntoGeometrico(ultima.b)
            ].sort().join("|"),
            edges: grupo.map(arista => arista.key),
            start: primera.a,
            end: ultima.b,
            length: grupo.reduce(
                (total, arista) => total + distanciaPuntos(arista.a, arista.b),
                0
            ),
            openings
        };
    });
}

function normalizarRecintosInstalaciones(){

    if(!elementosPlano.length || !areas.length)
        return;

    elementosPlano.forEach(elemento => {
        const indiceTramo = segmentos.findIndex(segmento =>
            (segmento.desde === elemento.desde &&
                segmento.hasta === elemento.hasta) ||
            (segmento.desde === elemento.hasta &&
                segmento.hasta === elemento.desde)
        );
        if(indiceTramo < 0)
            return;

        const candidatos = areas.filter(recinto =>
            obtenerTramosRecinto(recinto).some(tramo =>
                tramo.indice === indiceTramo
            )
        );
        if(!candidatos.length)
            return;

        const idsAnteriores = String(elemento.roomId || "")
            .split("-")
            .filter(valor => /^-?\d+$/.test(valor))
            .map(Number);
        const anteriores = new Set(idsAnteriores);

        candidatos.sort((a, b) => {
            const coincidenciaA = a.vertices.filter(id => anteriores.has(id)).length;
            const coincidenciaB = b.vertices.filter(id => anteriores.has(id)).length;
            if(coincidenciaA !== coincidenciaB)
                return coincidenciaB - coincidenciaA;
            return 0;
        });

        elemento.roomId = candidatos[0].id;
    });
}

function recalcularAreas(){
    const firmaActual = JSON.stringify({
        vertices: vertices.map(vertice => [vertice.x, vertice.y]),
        segmentos: segmentos.map(segmento => [segmento.desde, segmento.hasta])
    });
    if(preservarAreasImportadas){
        preservarAreasImportadas = false;
        firmaGeometriaPlano = firmaActual;
        normalizarRecintosInstalaciones();
        areas.forEach(area => {
            area.paintSelection = normalizarSeleccionPintura(area.paintSelection);
            area.paintDetails = normalizarDetallesPintura(area.paintDetails);
            area.paintWalls = obtenerParedesRecinto(area).map(pared => ({
                ...pared,
                selected: area.paintSelection.walls[pared.key] !== false
            }));
        });
        return;
    }
    if(firmaGeometriaPlano === firmaActual)
        return;
    firmaGeometriaPlano = firmaActual;
    const caras =
        encontrarCarasInteriores();

    const areasAnteriores = new Map(
        areas.map(a => [
            normalizarCiclo(a.vertices),
            a
        ])
    );
    const areasAnterioresPorContorno = new Map(
        areas
            .map(area => [
                normalizarContornoGeometrico(area.vertices),
                area
            ])
            .filter(([clave]) => clave !== null)
    );

    areas = [];

    caras.forEach(c => {

        const ids =
            c
            .split("-")
            .map(Number);

        const area =
            calcularAreaPoligono(
                ids
            );

        const anterior = areasAnteriores.get(c) ||
            areasAnterioresPorContorno.get(
                normalizarContornoGeometrico(ids)
            );

        areas.push({

            id: c,

            vertices: ids,

            area,

            height: anterior && Number.isFinite(anterior.height)
                ? anterior.height
                : null,

            ceilingSteps: normalizarZonasTecho(
                anterior && anterior.ceilingSteps
            ),

            paintSelection: normalizarSeleccionPintura(
                anterior && anterior.paintSelection
            ),
            paintDetails: normalizarDetallesPintura(
                anterior && anterior.paintDetails
            )

        });

    });
    normalizarRecintosInstalaciones();

}

function encontrarCarasInteriores(){

    const adyacencia = new Map(
        vertices.map(v => [v.id, new Set()])
    );

    segmentos.forEach((s, segmentoIndice) => {
        if(
            s.desde === s.hasta ||
            !adyacencia.has(s.desde) ||
            !adyacencia.has(s.hasta)
        ){
            return;
        }

        const inicio = vertices[s.desde];
        const fin = vertices[s.hasta];
        const dx = fin.x - inicio.x;
        const dy = fin.y - inicio.y;
        const longitudCuadrada = dx * dx + dy * dy;
        if(longitudCuadrada <= 1e-12)
            return;

        const puntos = [{ id: s.desde, posicion: 0 }];
        vertices.forEach(v => {
            if(v.id === s.desde || v.id === s.hasta)
                return;

            const continuacionColineal = segmentos.some((otro, otroIndice) => {
                if(
                    otroIndice === segmentoIndice ||
                    (otro.desde !== v.id && otro.hasta !== v.id)
                ){
                    return false;
                }

                const otroInicio = vertices[otro.desde];
                const otroFin = vertices[otro.hasta];
                return otroInicio && otroFin &&
                    segmentosSobreMismaRecta(
                        inicio,
                        fin,
                        otroInicio,
                        otroFin
                    );
            });
            if(!continuacionColineal)
                return;

            const vx = v.x - inicio.x;
            const vy = v.y - inicio.y;
            const posicion = (vx * dx + vy * dy) / longitudCuadrada;
            if(posicion <= 1e-8 || posicion >= 1 - 1e-8)
                return;

            const distanciaLinea = Math.abs(vx * dy - vy * dx) /
                Math.sqrt(longitudCuadrada);
            if(distanciaLinea <= 1e-6)
                puntos.push({ id: v.id, posicion });
        });
        puntos.push({ id: s.hasta, posicion: 1 });
        puntos.sort((a, b) => a.posicion - b.posicion);

        for(let i = 0; i < puntos.length - 1; i++){
            const desde = puntos[i].id;
            const hasta = puntos[i + 1].id;
            adyacencia.get(desde).add(hasta);
            adyacencia.get(hasta).add(desde);
        }
    });

    adyacencia.forEach((vecinos, id) => {
        const origen = vertices[id];
        const ordenados = [...vecinos].sort((a, b) => {
            const puntoA = vertices[a];
            const puntoB = vertices[b];
            const anguloA = Math.atan2(
                puntoA.y - origen.y,
                puntoA.x - origen.x
            );
            const anguloB = Math.atan2(
                puntoB.y - origen.y,
                puntoB.x - origen.x
            );

            return anguloA - anguloB || a - b;
        });

        adyacencia.set(id, ordenados);
    });

    const visitadas = new Set();
    const caras = new Set();
    const limitePasos = [...adyacencia.values()].reduce(
        (total, vecinos) => total + vecinos.length,
        1
    );

    adyacencia.forEach((vecinos, origen) => {
        vecinos.forEach(destino => {
            const primeraArista = `${origen}>${destino}`;
            if(visitadas.has(primeraArista)){
                return;
            }

            let desde = origen;
            let hasta = destino;
            const cara = [];
            let cerrada = false;
            let pasos = 0;

            while(pasos++ < limitePasos){
                const clave = `${desde}>${hasta}`;
                if(visitadas.has(clave)){
                    cerrada = desde === origen && hasta === destino;
                    break;
                }

                visitadas.add(clave);
                cara.push(desde);

                const salidas = adyacencia.get(hasta);
                const indiceReverso = salidas.indexOf(desde);
                if(indiceReverso < 0 || salidas.length === 0){
                    break;
                }

                const siguiente = salidas[
                    (indiceReverso - 1 + salidas.length) % salidas.length
                ];
                desde = hasta;
                hasta = siguiente;

                if(desde === origen && hasta === destino){
                    cerrada = true;
                    break;
                }
            }

            if(cerrada && cara.length >= 3 && calcularAreaFirmada(cara) > 0){
                caras.add(normalizarCiclo(cara));
            }
        });
    });

    return [...caras];
}

function calcularDatosRecintos(){

    areas.forEach(recinto => {
        recinto.volume = null;
        recinto.paintArea = null;
        recinto.ceilingSurface = null;
        recinto.errorZona = false;
        recinto.paintSelection = normalizarSeleccionPintura(
            recinto.paintSelection
        );
        recinto.paintDetails = normalizarDetallesPintura(
            recinto.paintDetails
        );

        const puntos = puntosDelRecinto(recinto);
        const zonas = recinto.ceilingSteps;
        const zonasInvalidas = zonas.some((zona, indice) => {
            const superficieZona = areaDePuntos(zona.vertices);
            return superficieZona <= 1e-8 ||
                superficieZona >= recinto.area - 1e-8 ||
                !zona.vertices.every(punto =>
                    puntoDentroDePoligono(punto, puntos)
                ) ||
                !zonaDentroDelRecinto(zona.vertices, puntos) ||
                zonas.slice(indice + 1).some(otra =>
                    zonasSeSolapan(zona.vertices, otra.vertices)
                );
        });
        if(zonasInvalidas){
            recinto.errorZona = true;
            return;
        }

        const alturaValida = Number.isFinite(recinto.height) &&
            recinto.height > 0;
        if(alturaValida){
            let volumen = recinto.area * recinto.height;
            zonas.forEach(zona => {
                volumen += areaDePuntos(zona.vertices) *
                    (zona.height - recinto.height);
            });
            recinto.volume = volumen;
        }

        const superficieEscalones = zonas.length && alturaValida
            ? calcularSuperficieEscalones(recinto, puntos)
            : zonas.length
                ? NaN
                : 0;
        if(Number.isFinite(superficieEscalones))
            recinto.ceilingSurface = recinto.area + superficieEscalones;

        recinto.paintWalls = obtenerParedesRecinto(recinto).map(pared => {
            const seleccionada =
                recinto.paintSelection.walls[pared.key] !== false;
            const edges = new Set(pared.edges);
            let superficie = null;
            if(alturaValida){
                const superficieBruta = calcularSuperficieMuros(
                    recinto,
                    puntos,
                    edges
                );
                const descuento = calcularDescuentoAberturas(
                    recinto,
                    puntos,
                    edges
                );
                if(Number.isFinite(superficieBruta) &&
                    Number.isFinite(descuento)){
                    superficie = Math.max(0, superficieBruta - descuento);
                }
            }

            return {
                ...pared,
                selected: seleccionada,
                surface: superficie
            };
        });

        const paredesSeleccionadas = recinto.paintWalls.filter(pared =>
            pared.selected
        );
        const techoSeleccionado = recinto.paintSelection.ceiling;
        const superficieTechoSeleccionada = techoSeleccionado
            ? recinto.ceilingSurface
            : 0;
        const superficiesParedesSeleccionadas = paredesSeleccionadas.map(
            pared => pared.surface
        );
        if(
            (techoSeleccionado &&
                !Number.isFinite(superficieTechoSeleccionada)) ||
            superficiesParedesSeleccionadas.some(superficie =>
                !Number.isFinite(superficie)
            )
        ){
            return;
        }

        recinto.paintArea = superficieTechoSeleccionada +
            superficiesParedesSeleccionadas.reduce(
                (total, superficie) => total + superficie,
                0
            );
    });
}

function iniciarZonaTecho(roomId){

    const recinto = areas.find(area => area.id === roomId);
    if(!recinto || !Number.isFinite(recinto.height)){
        alert("Introduce primero la altura general del recinto");
        return;
    }

    if(
        zonaTechoEnEdicion &&
        zonaTechoEnEdicion.areaId === roomId
    ){
        cancelarZonaTecho();
        return;
    }

    document.querySelector('[data-section="rooms"]').open = true;
    zonaTechoEnEdicion = {
        areaId: roomId,
        points: []
    };
    mensajeZonaTecho = "";
    modoCerrar = false;
    actualizarBotonCerrar();
    actualizar();
    document.getElementById("longitud").focus();
}

function cancelarZonaTecho(){

    zonaTechoEnEdicion = null;
    mensajeZonaTecho = "";
    actualizar();
}

function guardarZonaTecho(){

    const edicion = zonaTechoEnEdicion;
    const recinto = edicion &&
        areas.find(area => area.id === edicion.areaId);
    const campoAltura = document.getElementById("alturaZona");
    const altura = campoAltura ? Number(campoAltura.value) : NaN;

    if(!recinto || !edicion){
        return;
    }
    edicion.height = campoAltura ? campoAltura.value : "";

    if(!Number.isFinite(altura) || altura <= 0){
        mensajeZonaTecho = "Introduce una altura mayor que cero.";
        actualizarAlturas();
        return;
    }

    if(edicion.points.length < 3){
        mensajeZonaTecho = "Marca al menos tres puntos para definir la zona.";
        actualizarAlturas();
        return;
    }

    if(!edicion.closed){
        mensajeZonaTecho = "Cierra el contorno antes de guardar la zona.";
        actualizarAlturas();
        return;
    }

    const puntos = quitarPuntoDuplicadoFinal(
        edicion.points.map(({ x, y }) => ({ x, y }))
    );
    const superficie = areaDePuntos(puntos);
    if(
        superficie <= 1e-8 ||
        poligonoSeCruza(puntos) ||
        !zonaDentroDelRecinto(puntos, puntosDelRecinto(recinto))
    ){
        mensajeZonaTecho =
            "La zona debe ser un polígono válido situado dentro del recinto.";
        actualizarAlturas();
        return;
    }

    if(
        superficie >= recinto.area - 1e-8 ||
        recinto.ceilingSteps.some(zona => zonasSeSolapan(puntos, zona.vertices))
    ){
        mensajeZonaTecho =
            "La zona debe ocupar solo una parte del recinto y no solaparse con otras zonas.";
        actualizarAlturas();
        return;
    }

    guardarEstado();
    recinto.ceilingSteps.push({
        vertices: puntos.map(punto => ({ x: punto.x, y: punto.y })),
        height: altura
    });
    zonaTechoEnEdicion = null;
    mensajeZonaTecho = "";
    actualizar();
}

function agregarTramoZonaTecho(dir, longitud){

    const edicion = zonaTechoEnEdicion;
    const recinto = edicion &&
        areas.find(area => area.id === edicion.areaId);
    if(!edicion || !recinto)
        return;
    if(edicion.closed){
        mensajeZonaTecho = "El contorno ya está cerrado.";
        actualizarAlturas();
        return;
    }
    if(!edicion.points.length){
        mensajeZonaTecho = "Haz clic en el plano para elegir el punto inicial.";
        actualizarAlturas();
        return;
    }

    const origen = edicion.points[edicion.points.length - 1];
    let punto = { x: origen.x, y: origen.y };
    switch(dir){
        case "R":
            punto.x += longitud;
            break;
        case "L":
            punto.x -= longitud;
            break;
        case "U":
            punto.y += longitud;
            break;
        case "D":
            punto.y -= longitud;
            break;
        default:
            return;
    }

    const puntosRecinto = puntosDelRecinto(recinto);
    if(!segmentoDentroDePoligono(origen, punto, puntosRecinto)){
        mensajeZonaTecho = "El tramo debe permanecer dentro del recinto.";
        actualizarAlturas();
        return;
    }

    const inicio = edicion.points[0];
    if(distanciaPuntos(punto, inicio) < 1e-8){
        if(edicion.points.length < 3){
            mensajeZonaTecho = "El escalón debe tener al menos tres lados.";
            actualizarAlturas();
            return;
        }
        edicion.closed = true;
    }else{
        if(edicion.points.some(actual =>
            distanciaPuntos(actual, punto) < 1e-8
        )){
            mensajeZonaTecho =
                "Ese punto ya forma parte del contorno; vuelve al inicio para cerrarlo.";
            actualizarAlturas();
            return;
        }

        if(edicion.points.length >= 2 &&
            segmentosSeCruzanEnInterior(
                edicion.points[edicion.points.length - 2],
                origen,
                origen,
                punto
            )){
            mensajeZonaTecho = "El tramo no puede cruzar el contorno dibujado.";
            actualizarAlturas();
            return;
        }
        edicion.points.push(punto);
    }

    mensajeZonaTecho = "";
    document.getElementById("longitud").value = "";
    actualizar();
    document.getElementById("longitud").focus();
}

function segmentoDentroDePoligono(a, b, poligono){

    if(!puntoDentroDePoligono(a, poligono) || !puntoDentroDePoligono(b, poligono))
        return false;
    for(const fraccion of [0.1, 0.25, 0.5, 0.75, 0.9]){
        const punto = {
            x: a.x + (b.x - a.x) * fraccion,
            y: a.y + (b.y - a.y) * fraccion
        };
        if(!puntoDentroDePoligono(punto, poligono))
            return false;
    }

    for(let i = 0; i < poligono.length; i++){
        const c = poligono[i];
        const d = poligono[(i + 1) % poligono.length];
        if(segmentosSeCruzanEnInterior(a, b, c, d))
            return false;
    }

    return true;
}

function cerrarContornoZonaTecho(){

    const edicion = zonaTechoEnEdicion;
    if(!edicion || edicion.points.length < 3)
        return;

    const actual = edicion.points[edicion.points.length - 1];
    const inicio = edicion.points[0];
    const recinto = areas.find(area => area.id === edicion.areaId);
    if(!recinto || !segmentoDentroDePoligono(
        actual,
        inicio,
        puntosDelRecinto(recinto)
    )){
        mensajeZonaTecho = "El lado de cierre debe permanecer dentro del recinto.";
        actualizarAlturas();
        return;
    }

    if(edicion.points.length > 2){
        const prev = edicion.points[edicion.points.length - 2];
        if(segmentosSeCruzanEnInterior(
            prev,
            actual,
            actual,
            inicio
        )){
            mensajeZonaTecho = "El lado de cierre cruza el contorno.";
            actualizarAlturas();
            return;
        }
    }

    edicion.closed = true;
    mensajeZonaTecho = "";
    actualizar();
}

function quitarPuntoDuplicadoFinal(puntos){

    if(
        puntos.length > 1 &&
        distanciaPuntos(puntos[0], puntos[puntos.length - 1]) < 1e-8
    ){
        puntos.pop();
    }

    return puntos;
}

function eliminarZonaTecho(roomId, zoneIndex){

    const recinto = areas.find(area => area.id === roomId);
    if(!recinto || !recinto.ceilingSteps[zoneIndex])
        return;

    guardarEstado();
    recinto.ceilingSteps.splice(zoneIndex, 1);
    actualizar();
}

function gestionarCambioAlturas(event){

    const campo = event.target;
    if(campo.dataset.paintCeiling !== undefined ||
        campo.dataset.paintWall !== undefined){
        const recinto = areas.find(area =>
            area.id === campo.dataset.roomId
        );
        if(!recinto)
            return;

        const selection = normalizarSeleccionPintura(
            recinto.paintSelection
        );
        if(campo.dataset.paintCeiling !== undefined){
            if(selection.ceiling === campo.checked)
                return;
            selection.ceiling = campo.checked;
        }else{
            const key = campo.dataset.paintWall;
            if((selection.walls[key] !== false) === campo.checked)
                return;
            selection.walls[key] = campo.checked;
        }

        guardarEstado();
        recinto.paintSelection = selection;
        actualizar();
        return;
    }

    if(campo.classList.contains("room-height-input")){
        const recinto = areas.find(area =>
            area.id === campo.dataset.roomId
        );
        const altura = Number(campo.value);
        if(!recinto)
            return;

        if(!Number.isFinite(altura) || altura <= 0){
            alert("La altura debe ser mayor que cero");
            actualizarAlturas();
            return;
        }

        if(recinto.height === altura)
            return;

        guardarEstado();
        recinto.height = altura;
        actualizar();
    }
}

function seleccionarTodasLasParedes(roomId){

    const recinto = areas.find(area => area.id === roomId);
    if(!recinto)
        return;

    const paredes = recinto.paintWalls || obtenerParedesRecinto(recinto);
    if(!paredes.length)
        return;

    const seleccionadas = paredes.every(pared =>
        recinto.paintSelection.walls[pared.key] !== false
    );
    const selection = normalizarSeleccionPintura(recinto.paintSelection);
    paredes.forEach(pared => {
        selection.walls[pared.key] = !seleccionadas;
    });

    guardarEstado();
    recinto.paintSelection = selection;
    actualizar();
}

function seleccionarTodasLasSuperficiesRecinto(roomId){

    const recinto = areas.find(area => area.id === roomId);
    if(!recinto)
        return;

    const paredes = recinto.paintWalls || obtenerParedesRecinto(recinto);
    if(
        recinto.paintSelection.ceiling &&
        paredes.every(pared =>
            recinto.paintSelection.walls[pared.key] !== false
        )
    ){
        return;
    }

    guardarEstado();
    recinto.paintSelection = {
        ceiling: true,
        walls: {}
    };
    actualizar();
}

function seleccionarTodasLasSuperficies(){

    if(!areas.length)
        return;

    guardarEstado();
    areas.forEach(recinto => {
        recinto.paintSelection = {
            ceiling: true,
            walls: {}
        };
    });
    actualizar();
}

function seleccionarRecinto(roomId, alternar = true){

    if(!areas.some(area => area.id === roomId))
        return;

    const desdePlano = seccionTrabajo === "plano";
    if(desdePlano)
        seleccionarSeccionTrabajo("recintos");

    if(recintoSeleccionado === roomId && alternar && !desdePlano){
        recintoSeleccionado = null;
        recintosExpandidos.delete(roomId);
        actualizarAlturas();
        if(recintoEnfocado === roomId)
            volverVistaCompleta();
        else
            dibujar();
        return;
    }

    recintoSeleccionado = roomId;
    if(seccionTrabajo === "dibujar")
        seleccionarSeccionTrabajo("recintos");
    recintosExpandidos.clear();
    recintosExpandidos.add(roomId);
    document.querySelector('[data-section="rooms"]').open = true;
    actualizarAlturas();
    dibujar();

    const tarjeta = [...document.querySelectorAll(".room-height-card")]
        .find(elemento => elemento.dataset.roomId === roomId);
    if(tarjeta){
        tarjeta.open = true;
        tarjeta.scrollIntoView({ block: "nearest" });
    }
}

function enfocarRecinto(roomId){

    const recinto = areas.find(area => area.id === roomId);
    if(!recinto)
        return;
    if(!recintoEnfocado){
        vistaCompletaAnterior = {
            zoom: zoomPlano,
            desplazamiento: { ...desplazamientoPlano }
        };
    }

    recintoEnfocado = roomId;
    actualizarListaElementosPlano();
    ajustarVistaRecinto(roomId);
    document.getElementById("btnVolverPlanoCompleto").hidden = false;
    actualizarIndicadorZoom();
    seleccionarRecinto(roomId, false);
}

function volverVistaCompleta(){

    if(!recintoEnfocado)
        return;

    recintoEnfocado = null;
    actualizarListaElementosPlano();
    if(vistaCompletaAnterior){
        zoomPlano = vistaCompletaAnterior.zoom;
        desplazamientoPlano = {
            ...vistaCompletaAnterior.desplazamiento
        };
    }
    vistaCompletaAnterior = null;
    document.getElementById("btnVolverPlanoCompleto").hidden = true;
    actualizarIndicadorZoom();
    dibujar();
}

function editarAberturaDesdePlano(indice){
    if(!Number.isInteger(indice) || !segmentos[indice])
        return;
    if(seccionTrabajo !== "recintos")
        seleccionarSeccionTrabajo("recintos");
    segmentoSeleccionado = indice;
    elementoPlanoSeleccionado = null;
    previsualizacionDimension = null;
    tipoAberturaBorrador = segmentos[indice].apertura
        ? segmentos[indice].apertura.tipo
        : null;
    actualizar();
    document.querySelector('[data-section="rooms"]').open = true;
    document.getElementById("detalleAberturas").open = true;
    setTimeout(() => {
        const detalle = document.getElementById("detalleAberturas");
        detalle && detalle.scrollIntoView({
            behavior: "smooth",
            block: "center"
        });
        const enfocarCampo = () => {
            const campo = document.getElementById("tipoAbertura") ||
                document.querySelector("#editorAbertura input, #editorAbertura select");
            campo && campo.focus({
                preventScroll: true
            });
        };
        enfocarCampo();
        setTimeout(enfocarCampo, 120);
    }, 40);
}

function seleccionarSegmento(indice, abrirEdicion = true){

    if(!Number.isInteger(indice) || !segmentos[indice])
        return;

    if(segmentoSeleccionado === indice){
        if(!abrirEdicion){
            limpiarSeleccionSegmento();
        }else{
            tipoAberturaBorrador = segmentos[indice].apertura
                ? segmentos[indice].apertura.tipo
                : null;
            document.querySelector('[data-section="rooms"]').open = true;
            if(seccionTrabajo === "recintos"){
                document.getElementById("detalleAberturas").open = true;
                setTimeout(() => {
                    const campo = document.getElementById("tipoAbertura");
                    campo && campo.focus({ preventScroll: true });
                }, 0);
            }
            actualizar();
        }
        return;
    }

    segmentoSeleccionado = indice;
    elementoPlanoSeleccionado = null;
    previsualizacionDimension = null;
    tipoAberturaBorrador = segmentos[indice].apertura
        ? segmentos[indice].apertura.tipo
        : null;
    if(abrirEdicion){
        document.querySelector('[data-section="rooms"]').open = true;
        if(seccionTrabajo === "dibujar"){
            document.getElementById("detalleDimensiones").open = true;
            const campo = document.getElementById("longitudTramoSeleccionado");
            setTimeout(() => campo && campo.focus(), 0);
        }else if(seccionTrabajo === "recintos"){
            document.getElementById("detalleAberturas").open = true;
            setTimeout(() => {
                const campo = document.getElementById("tipoAbertura");
                campo && campo.focus();
            }, 0);
        }
    }
    actualizar();
}

function limpiarSeleccionSegmento(){

    segmentoSeleccionado = null;
    tipoAberturaBorrador = null;
    elementoPlanoSeleccionado = null;
    previsualizacionDimension = null;
    actualizar();
}

function orientacionCasiOrtogonal(dx, dy){

    const mayor = Math.max(Math.abs(dx), Math.abs(dy));
    const menor = Math.min(Math.abs(dx), Math.abs(dy));
    if(mayor <= 1e-8 || menor > 0.01 || menor > mayor * 0.05)
        return null;
    return Math.abs(dx) > Math.abs(dy) ? "horizontal" : "vertical";
}

function calcularCambioDimension(indice, longitud, extremoMovido = "hasta"){

    const segmento = segmentos[indice];
    if(!segmento || !Number.isFinite(longitud) || longitud <= 0)
        throw new Error("Introduce una longitud mayor que cero.");
    if(extremoMovido !== "desde" && extremoMovido !== "hasta")
        throw new Error("Elige el extremo que quieres mover.");

    const fijoId = extremoMovido === "hasta" ? segmento.desde : segmento.hasta;
    const movilId = segmento[extremoMovido];
    const inicio = vertices[fijoId];
    const extremo = vertices[movilId];
    const tolerancia = 1e-8;
    if(Math.abs(distanciaPuntos(inicio, extremo) - longitud) <= tolerancia){
        throw new Error("La nueva longitud coincide con la que ya tiene el tramo.");
    }
    const orientacion = orientacionCasiOrtogonal(
        extremo.x - inicio.x, extremo.y - inicio.y
    );
    if(!orientacion)
        throw new Error("Solo se pueden editar tramos horizontales, verticales o ligeramente inclinados.");

    const horizontal = orientacion === "horizontal";
    const diferenciaMenor = horizontal
        ? extremo.y - inicio.y
        : extremo.x - inicio.x;
    if(longitud <= Math.abs(diferenciaMenor))
        throw new Error("La longitud es demasiado pequeña para conservar el desplazamiento lateral de este tramo.");
    const distanciaEje = Math.sqrt(longitud * longitud - diferenciaMenor * diferenciaMenor);
    const nuevaPosicion = horizontal
        ? {
            x: inicio.x + Math.sign(extremo.x - inicio.x) * distanciaEje,
            y: extremo.y
        }
        : {
            x: extremo.x,
            y: inicio.y + Math.sign(extremo.y - inicio.y) * distanciaEje
        };
    const desplazamiento = horizontal
        ? nuevaPosicion.x - extremo.x
        : nuevaPosicion.y - extremo.y;
    const verticesMovidos = new Set([movilId]);
    const colaVertices = [movilId];
    const recorrerHorizontal = !horizontal;

    while(colaVertices.length){
        const verticeId = colaVertices.pop();
        segmentos.forEach(tramo => {
            if(tramo.desde !== verticeId && tramo.hasta !== verticeId)
                return;
            const puntoA = vertices[tramo.desde];
            const puntoB = vertices[tramo.hasta];
            const esHorizontal = Math.abs(puntoA.y - puntoB.y) <= tolerancia;
            const esVertical = Math.abs(puntoA.x - puntoB.x) <= tolerancia;
            if(
                (recorrerHorizontal && !esHorizontal) ||
                (!recorrerHorizontal && !esVertical)
            ){
                return;
            }

            const vecino = tramo.desde === verticeId
                ? tramo.hasta
                : tramo.desde;
            if(!verticesMovidos.has(vecino)){
                verticesMovidos.add(vecino);
                colaVertices.push(vecino);
            }
        });
    }

    if(verticesMovidos.has(fijoId)){
        throw new Error(
            "La pared forma un ciclo ortogonal que no permite ajustar este lado de forma independiente."
        );
    }

    const verticesNuevos = vertices.map((vertice, indice) => ({
        ...vertice,
        ...(verticesMovidos.has(indice)
            ? horizontal
                ? { x: vertice.x + desplazamiento }
                : { y: vertice.y + desplazamiento }
            : {})
    }));

    const segmentosAfectados = [];
    segmentos.forEach((tramo, tramoIndice) => {
        if(
            !verticesMovidos.has(tramo.desde) &&
            !verticesMovidos.has(tramo.hasta)
        ){
            return;
        }

        const puntoA = verticesNuevos[tramo.desde];
        const puntoB = verticesNuevos[tramo.hasta];
        const dx = puntoB.x - puntoA.x;
        const dy = puntoB.y - puntoA.y;
        const longitudNueva = Math.hypot(dx, dy);
        const antiguoDx =
            vertices[tramo.hasta].x - vertices[tramo.desde].x;
        const antiguoDy =
            vertices[tramo.hasta].y - vertices[tramo.desde].y;

        if(longitudNueva <= tolerancia){
            throw new Error(`El cambio dejaría el tramo ${tramoIndice + 1} sin longitud.`);
        }
        if(tramo.apertura && tramo.apertura.tipo === "puerta" &&
            2 * (tramo.apertura.marco || 0) >= longitudNueva){
            throw new Error(`El marco de la puerta del tramo ${tramoIndice + 1} no cabe en la nueva longitud.`);
        }
        const orientacionAnterior = orientacionCasiOrtogonal(antiguoDx, antiguoDy);
        const orientacionNueva = orientacionCasiOrtogonal(dx, dy);
        const conservaDesplazamientoLateral = orientacionAnterior === "horizontal"
            ? Math.abs(dy - antiguoDy) <= tolerancia
            : orientacionAnterior === "vertical"
                ? Math.abs(dx - antiguoDx) <= tolerancia
                : false;
        const conservaAngulo = Math.abs(antiguoDx * dy - antiguoDy * dx) <=
            tolerancia * Math.max(1, longitudNueva * Math.hypot(antiguoDx, antiguoDy));
        if(antiguoDx * dx + antiguoDy * dy <= 0 ||
            (!conservaAngulo && !(conservaDesplazamientoLateral &&
                orientacionAnterior === orientacionNueva))){
            throw new Error(
                `El cambio alteraría demasiado el tramo ${tramoIndice + 1} ` +
                `(V${tramo.desde + 1}, ID ${tramo.desde} → V${tramo.hasta + 1}, ID ${tramo.hasta}). ` +
                "Prueba a mover el otro extremo."
            );
        }

        segmentosAfectados.push({
            indice: tramoIndice,
            longitud: longitudNueva
        });
    });

    for(const afectado of segmentosAfectados){
        const tramo = segmentos[afectado.indice];
        for(let i = 0; i < segmentos.length; i++){
            if(i === afectado.indice)
                continue;
            const otro = segmentos[i];
            if(tramo.desde === otro.desde || tramo.desde === otro.hasta ||
                tramo.hasta === otro.desde || tramo.hasta === otro.hasta)
                continue;
            const antes = segmentosSeCruzanEnInterior(
                vertices[tramo.desde], vertices[tramo.hasta],
                vertices[otro.desde], vertices[otro.hasta]
            );
            if(!antes && segmentosSeCruzanEnInterior(
                verticesNuevos[tramo.desde], verticesNuevos[tramo.hasta],
                verticesNuevos[otro.desde], verticesNuevos[otro.hasta]
            )){
                throw new Error(
                    `El cambio cruzaría el tramo ${afectado.indice + 1} ` +
                    `(ID ${tramo.desde}–${tramo.hasta}) con el tramo ${i + 1} ` +
                    `(ID ${otro.desde}–${otro.hasta}).`
                );
            }
        }
    }

    const estadosParedes = new Map(areas.map(area => [
        area.id,
        new Map(obtenerParedesRecinto(area).flatMap(pared =>
            pared.edges.map(edge => [
                edge, area.paintSelection.walls[pared.key] !== false
            ])
        ))
    ]));
    const verticesAnteriores = vertices;
    const areasAnteriores = areas;
    let areasNuevas;
    try{
        vertices = verticesNuevos;
        recalcularAreas();
        areas.forEach(area => {
            const estados = estadosParedes.get(area.id);
            if(!estados)
                return;
            const seleccion = {};
            obtenerParedesRecinto(area).forEach(pared => {
                const valores = new Set(pared.edges.map(edge => estados.get(edge)));
                if(valores.size !== 1 || valores.has(undefined))
                    throw new Error("El cambio uniría o modificaría paredes con selecciones de pintura distintas.");
                if(valores.has(false))
                    seleccion[pared.key] = false;
            });
            area.paintSelection.walls = seleccion;
        });
        calcularDatosRecintos();
        areas.forEach(area => {
            const anterior = areasAnteriores.find(item => item.id === area.id);
            if(poligonoSeCruza(puntosDelRecinto(area)))
                throw new Error("El cambio cruzaría las paredes de un recinto.");
            if(area.errorZona && anterior && !anterior.errorZona)
                throw new Error(`El cambio dejaría una zona de techo fuera del recinto ${areas.indexOf(area) + 1}.`);
        });
        areasNuevas = areas.map(area => ({
            id: area.id,
            area: area.area,
            paintSelection: area.paintSelection
                ? JSON.parse(JSON.stringify(area.paintSelection))
                : null,
            paintDetails: area.paintDetails
                ? JSON.parse(JSON.stringify(area.paintDetails))
                : {}
        }));
    }finally{
        vertices = verticesAnteriores;
        areas = areasAnteriores;
    }

    if(areasNuevas.some(area => !Number.isFinite(area.area) || area.area <= 0)){
        throw new Error("El cambio produciría un recinto con un área inválida.");
    }
    const recintosAnteriores = new Set(areas.map(area => area.id));
    const recintosNuevos = new Set(areasNuevas.map(area => area.id));
    if(
        recintosAnteriores.size !== recintosNuevos.size ||
        [...recintosAnteriores].some(id => !recintosNuevos.has(id))
    ){
        throw new Error("El cambio alteraría la conexión de los recintos.");
    }

    return {
        segmentoIndice: indice,
        longitud,
        extremo: extremoMovido,
        verticeId: movilId,
        nuevaPosicion,
        verticesNuevos,
        verticesMovidos: [...verticesMovidos],
        segmentosAfectados,
        areas: areasNuevas
    };
}

function previsualizarCambioDimension(){

    try{
        const longitud = Number(
            document.getElementById("longitudTramoSeleccionado").value
        );
        previsualizacionDimension = calcularCambioDimension(
            segmentoSeleccionado,
            longitud,
            document.getElementById("extremoDimension").value
        );
        actualizarAberturas();
        dibujar();
    }catch(error){
        alert(error.message);
    }
}

function aplicarCambioDimension(){

    const longitud = Number(
        document.getElementById("longitudTramoSeleccionado").value
    );
    try{
        const cambio = calcularCambioDimension(
            segmentoSeleccionado, longitud,
            document.getElementById("extremoDimension").value
        );
        guardarEstado();
        vertices = cambio.verticesNuevos.map(vertice => ({ ...vertice }));
        cambio.areas.forEach(nueva => {
            const area = areas.find(item => item.id === nueva.id);
            if(area)
                area.paintSelection = nueva.paintSelection;
        });
        cambio.segmentosAfectados.forEach(tramo => {
            segmentos[tramo.indice].len = tramo.longitud;
        });
        previsualizacionDimension = null;
        actualizar();
    }catch(error){
        alert(error.message);
    }
}

function cambiarTipoAbertura(tipo){

    tipoAberturaBorrador = tipo === "puerta" || tipo === "ventana" ||
        tipo === "pared" ? tipo : null;
    actualizarAberturas();
}

function guardarAberturaSeleccionada(){

    if(!Number.isInteger(segmentoSeleccionado) ||
        !segmentos[segmentoSeleccionado]){
        return;
    }

    const segmento = segmentos[segmentoSeleccionado];
    const tipo = tipoAberturaBorrador ||
        document.getElementById("tipoAbertura").value;
    if(tipo === "pared" || (!tipo && segmento.apertura)){
        if(!segmento.apertura)
            return;

        guardarEstado();
        delete segmento.apertura;
        tipoAberturaBorrador = null;
        actualizar();
        return;
    }
    if(!tipo){
        return;
    }

    const altura = Number(document.getElementById("alturaAbertura").value);
    if(!Number.isFinite(altura) || altura <= 0){
        alert("La altura de la abertura debe ser mayor que cero");
        return;
    }

    let apertura;
    if(tipo === "puerta"){
        const modelo = document.getElementById("modeloPuerta").value;
        const bisagra = document.getElementById("bisagraPuerta").value;
        const sentido = document.getElementById("sentidoPuerta").value;
        const campoMarco = document.getElementById("marcoPuerta");
        const marco = Number(campoMarco.value);
        if(campoMarco.value.trim() === "" || !Number.isFinite(marco) ||
            marco < 0 || 2 * marco >= segmento.len || marco >= altura){
            alert("El marco debe ser igual o mayor que cero y dejar ancho y altura libres positivos.");
            return;
        }
        if(
            !["exterior", "simple", "doble", "arco"].includes(modelo) ||
            !["izquierda", "derecha"].includes(bisagra) ||
            !["dentro", "fuera"].includes(sentido)
        ){
            alert("Revisa el modelo y el sentido de apertura de la puerta");
            return;
        }

        apertura = {
            tipo,
            modelo,
            altura,
            marco,
            bisagra,
            sentido
        };
    }else{
        const cantidad = Number(
            document.getElementById("cantidadVentanas").value
        );
        if(!Number.isInteger(cantidad) || cantidad < 1){
            alert("La cantidad de ventanas debe ser un entero mayor que cero");
            return;
        }

        apertura = {
            tipo: "ventana",
            altura,
            cantidad
        };
    }

    guardarEstado();
    segmento.apertura = apertura;
    tipoAberturaBorrador = apertura.tipo;
    actualizar();
}

function normalizarAbertura(apertura){

    if(!apertura || !["puerta", "ventana"].includes(apertura.tipo))
        return null;

    const altura = Number.isFinite(apertura.altura) && apertura.altura > 0
        ? apertura.altura
        : apertura.tipo === "puerta" ? 2.1 : 1.2;

    if(apertura.tipo === "ventana"){
        return {
            tipo: "ventana",
            altura,
            cantidad: Number.isInteger(apertura.cantidad) &&
                apertura.cantidad > 0
                ? apertura.cantidad
                : 1
        };
    }

    return {
        tipo: "puerta",
        modelo: ["exterior", "simple", "doble", "arco"].includes(apertura.modelo)
            ? apertura.modelo
            : "simple",
        altura,
        marco: apertura.marco === undefined ? 0 : apertura.marco,
        bisagra: ["izquierda", "derecha"].includes(apertura.bisagra)
            ? apertura.bisagra
            : "izquierda",
        sentido: ["dentro", "fuera"].includes(apertura.sentido)
            ? apertura.sentido
            : "dentro"
    };
}

function actualizarConfiguracionPintura(event){

    const campo = event.target;
    if(campo.id === "coberturaPintura"){
        const valor = Number(campo.value);
        if(!Number.isFinite(valor) || valor <= 0){
            alert("El rendimiento debe ser mayor que cero");
            campo.value = coberturaPintura;
            return;
        }
        if(valor === coberturaPintura)
            return;

        guardarEstado();
        coberturaPintura = valor;
        actualizarConsumos();
        return;
    }

    if(campo.id === "capasPintura"){
        const valor = Number(campo.value);
        if(!Number.isInteger(valor) || valor < 1){
            alert("El número de capas debe ser un entero mayor que cero");
            campo.value = capasPintura;
            return;
        }
        if(valor === capasPintura)
            return;

        guardarEstado();
        capasPintura = valor;
        actualizarConsumos();
    }
}

function calcularSuperficieMuros(recinto, puntos, aristasSeleccionadas){

    let superficie = 0;
    for(let i = 0; i < puntos.length; i++){
        const clave = claveAristaRecinto(
            recinto.vertices[i],
            recinto.vertices[(i + 1) % recinto.vertices.length]
        );
        if(aristasSeleccionadas && !aristasSeleccionadas.has(clave))
            continue;

        const a = puntos[i];
        const b = puntos[(i + 1) % puntos.length];
        const longitud = distanciaPuntos(a, b);
        if(longitud <= 1e-10)
            return NaN;
        const cortes = [0, 1];

        recinto.ceilingSteps.forEach(zona => {
            zona.vertices.forEach(punto => {
                if(puntoSobreArista(punto, a, b)){
                    cortes.push(
                        ((punto.x - a.x) * (b.x - a.x) +
                            (punto.y - a.y) * (b.y - a.y)) /
                        (longitud * longitud)
                    );
                }
            });
        });

        cortes.sort((x, y) => x - y);
        const cortesUnicos = cortes.filter((corte, indice) =>
            indice === 0 || Math.abs(corte - cortes[indice - 1]) > 1e-8
        );

        for(let corte = 0; corte < cortesUnicos.length - 1; corte++){
            const inicio = cortesUnicos[corte];
            const fin = cortesUnicos[corte + 1];
            if(fin - inicio <= 1e-8)
                continue;

            const puntoA = {
                x: a.x + (b.x - a.x) * inicio,
                y: a.y + (b.y - a.y) * inicio
            };
            const puntoB = {
                x: a.x + (b.x - a.x) * fin,
                y: a.y + (b.y - a.y) * fin
            };
            const interior = puntoInteriorEnArista(puntos, puntoA, puntoB);
            if(!interior)
                return NaN;

            superficie += longitud * (fin - inicio) *
                alturaEnPunto(recinto, interior);
        }
    }

    return superficie;
}

function calcularDescuentoAberturas(
    recinto,
    puntosRecinto,
    aristasSeleccionadas
){

    let descuento = 0;
    for(let i = 0; i < puntosRecinto.length; i++){
        const clave = claveAristaRecinto(
            recinto.vertices[i],
            recinto.vertices[(i + 1) % recinto.vertices.length]
        );
        if(aristasSeleccionadas && !aristasSeleccionadas.has(clave))
            continue;

        const a = puntosRecinto[i];
        const b = puntosRecinto[(i + 1) % puntosRecinto.length];
        const longitud = distanciaPuntos(a, b);
        if(longitud <= 1e-10)
            continue;

        const aberturas = [];
        segmentos.forEach(segmento => {
            if(!segmento.apertura)
                return;
            const inicio = vertices[segmento.desde];
            const fin = vertices[segmento.hasta];
            const solapamiento = solapamientoEnArista(a, b, inicio, fin);
            if(!solapamiento){
                return;
            }
            aberturas.push({
                ...solapamiento,
                altura: segmento.apertura.altura
            });
        });

        if(!aberturas.length)
            continue;

        const cortes = [0, longitud];
        aberturas.forEach(abertura => {
            cortes.push(abertura.desde, abertura.hasta);
        });
        recinto.ceilingSteps.forEach(zona => {
            zona.vertices.forEach(punto => {
                if(puntoSobreArista(punto, a, b)){
                    cortes.push(
                        ((punto.x - a.x) * (b.x - a.x) +
                            (punto.y - a.y) * (b.y - a.y)) / longitud
                    );
                }
            });
        });
        cortes.sort((x, y) => x - y);

        for(let corte = 0; corte < cortes.length - 1; corte++){
            const desde = cortes[corte];
            const hasta = cortes[corte + 1];
            if(hasta - desde <= 1e-8)
                continue;

            const medio = (desde + hasta) / 2;
            const abertura = aberturas.find(item =>
                medio > item.desde - 1e-8 &&
                medio < item.hasta + 1e-8
            );
            if(!abertura)
                continue;

            const puntoEnDistancia = distancia => ({
                x: a.x + (b.x - a.x) * distancia / longitud,
                y: a.y + (b.y - a.y) * distancia / longitud
            });
            const interior = puntoInteriorEnArista(
                puntosRecinto,
                puntoEnDistancia(desde),
                puntoEnDistancia(hasta)
            );
            if(!interior)
                return NaN;

            descuento += (hasta - desde) * Math.min(
                abertura.altura,
                alturaEnPunto(recinto, interior)
            );
        }
    }

    return descuento;
}

function calcularSuperficieEscalones(recinto, puntosRecinto){

    let superficie = 0;
    const aristas = new Set();

    recinto.ceilingSteps.forEach(zona => {
        zona.vertices.forEach((a, i) => {
            const b = zona.vertices[(i + 1) % zona.vertices.length];
            const claveA = `${a.x.toFixed(8)},${a.y.toFixed(8)}`;
            const claveB = `${b.x.toFixed(8)},${b.y.toFixed(8)}`;
            const clave = [claveA, claveB].sort().join("|");
            if(aristas.has(clave))
                return;
            aristas.add(clave);

            const longitud = distanciaPuntos(a, b);
            const izquierda = puntoDesplazadoDeArista(a, b, 1);
            const derecha = puntoDesplazadoDeArista(a, b, -1);
            if(
                !puntoEstrictamenteDentroDePoligono(izquierda, puntosRecinto) ||
                !puntoEstrictamenteDentroDePoligono(derecha, puntosRecinto)
            ){
                return;
            }

            superficie += longitud * Math.abs(
                alturaEnPunto(recinto, izquierda) -
                alturaEnPunto(recinto, derecha)
            );
        });
    });

    return superficie;
}

function alturaEnPunto(recinto, punto){

    for(const zona of recinto.ceilingSteps){
        if(puntoDentroDePoligono(punto, zona.vertices))
            return zona.height;
    }

    return recinto.height;
}

function distanciaPuntos(a, b){

    return Math.hypot(b.x - a.x, b.y - a.y);
}

function segmentosSobreMismaRecta(a, b, c, d){

    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const cdx = d.x - c.x;
    const cdy = d.y - c.y;
    const longitudAB = Math.hypot(abx, aby);
    const longitudCD = Math.hypot(cdx, cdy);
    if(longitudAB <= 1e-10 || longitudCD <= 1e-10)
        return false;

    const paralelos = Math.abs(abx * cdy - aby * cdx) <=
        1e-8 * longitudAB * longitudCD;
    const distanciaLinea = Math.abs(
        (c.x - a.x) * aby - (c.y - a.y) * abx
    ) / longitudAB;

    return paralelos && distanciaLinea <= 1e-6;
}

function puntoInteriorEnArista(poligono, a, b){

    for(const lado of [1, -1]){
        for(const fraccion of [1e-5, 1e-6, 1e-7]){
            const punto = puntoDesplazadoDeArista(a, b, lado, fraccion);
            if(puntoEstrictamenteDentroDePoligono(punto, poligono))
                return punto;
        }
    }

    return null;
}

function puntoDesplazadoDeArista(a, b, lado, fraccion = 1e-5){

    const longitud = distanciaPuntos(a, b);
    if(longitud === 0)
        return { x: a.x, y: a.y };

    const desplazamiento = Math.min(1e-4, longitud * fraccion);
    return {
        x: (a.x + b.x) / 2 - (b.y - a.y) / longitud * desplazamiento * lado,
        y: (a.y + b.y) / 2 + (b.x - a.x) / longitud * desplazamiento * lado
    };
}

function puntoDentroDePoligono(punto, poligono){

    if(puntoSobrePoligono(punto, poligono))
        return true;

    let dentro = false;
    for(let i = 0, j = poligono.length - 1; i < poligono.length; j = i++){
        const a = poligono[i];
        const b = poligono[j];
        if(
            (a.y > punto.y) !== (b.y > punto.y) &&
            punto.x < (b.x - a.x) * (punto.y - a.y) / (b.y - a.y) + a.x
        ){
            dentro = !dentro;
        }
    }

    return dentro;
}

function puntoEstrictamenteDentroDePoligono(punto, poligono){

    return !puntoSobrePoligono(punto, poligono) &&
        puntoDentroDePoligono(punto, poligono);
}

function puntoSobrePoligono(punto, poligono){

    for(let i = 0; i < poligono.length; i++){
        if(puntoSobreArista(
            punto,
            poligono[i],
            poligono[(i + 1) % poligono.length]
        )){
            return true;
        }
    }

    return false;
}

function puntoSobreArista(punto, a, b){

    const cruz = (punto.y - a.y) * (b.x - a.x) -
        (punto.x - a.x) * (b.y - a.y);
    const tolerancia = 1e-9 * Math.max(1, distanciaPuntos(a, b));
    if(Math.abs(cruz) > tolerancia)
        return false;

    return punto.x >= Math.min(a.x, b.x) - tolerancia &&
        punto.x <= Math.max(a.x, b.x) + tolerancia &&
        punto.y >= Math.min(a.y, b.y) - tolerancia &&
        punto.y <= Math.max(a.y, b.y) + tolerancia;
}

function zonaDentroDelRecinto(zona, recinto){

    if(zona.some(punto => !puntoDentroDePoligono(punto, recinto)))
        return false;

    for(let i = 0; i < zona.length; i++){
        const a = zona[i];
        const b = zona[(i + 1) % zona.length];
        for(const fraccion of [0.25, 0.5, 0.75]){
            const muestra = {
                x: a.x + (b.x - a.x) * fraccion,
                y: a.y + (b.y - a.y) * fraccion
            };
            if(!puntoDentroDePoligono(muestra, recinto))
                return false;
        }

        for(let j = 0; j < recinto.length; j++){
            const c = recinto[j];
            const d = recinto[(j + 1) % recinto.length];
            if(segmentosSeCruzanEnInterior(a, b, c, d)){
                return false;
            }
        }
    }

    return !poligonoSeCruza(zona);
}

function zonasSeSolapan(zonaA, zonaB){

    if(
        puntoEstrictamenteDentroDePoligono(puntoInteriorDePoligono(zonaA), zonaB) ||
        puntoEstrictamenteDentroDePoligono(puntoInteriorDePoligono(zonaB), zonaA) ||
        zonaA.some(p => puntoEstrictamenteDentroDePoligono(p, zonaB)) ||
        zonaB.some(p => puntoEstrictamenteDentroDePoligono(p, zonaA))
    ){
        return true;
    }

    for(let i = 0; i < zonaA.length; i++){
        const a = zonaA[i];
        const b = zonaA[(i + 1) % zonaA.length];
        for(let j = 0; j < zonaB.length; j++){
            const c = zonaB[j];
            const d = zonaB[(j + 1) % zonaB.length];
            if(segmentosSeCruzanEnInterior(a, b, c, d)){
                return true;
            }
        }
    }

    return false;
}

function puntoInteriorDePoligono(poligono){

    const centro = centroideDePuntos(poligono);
    if(puntoEstrictamenteDentroDePoligono(centro, poligono))
        return centro;

    const sentido = calcularAreaFirmadaPuntos(poligono) >= 0 ? 1 : -1;
    for(let i = 0; i < poligono.length; i++){
        const punto = puntoDesplazadoDeArista(
            poligono[i],
            poligono[(i + 1) % poligono.length],
            sentido
        );
        if(puntoEstrictamenteDentroDePoligono(punto, poligono))
            return punto;
    }

    return centro;
}

function calcularAreaFirmadaPuntos(puntos){

    let suma = 0;
    for(let i = 0; i < puntos.length; i++){
        const a = puntos[i];
        const b = puntos[(i + 1) % puntos.length];
        suma += a.x * b.y - b.x * a.y;
    }

    return suma / 2;
}

function poligonoSeCruza(puntos){

    for(let i = 0; i < puntos.length; i++){
        const a = puntos[i];
        const b = puntos[(i + 1) % puntos.length];
        for(let j = i + 1; j < puntos.length; j++){
            if(j === i || j === (i + 1) % puntos.length ||
                i === (j + 1) % puntos.length){
                continue;
            }

            const c = puntos[j];
            const d = puntos[(j + 1) % puntos.length];
            if(segmentosSeCruzan(a, b, c, d))
                return true;
        }
    }

    return false;
}

function segmentosSeCruzan(a, b, c, d){

    const orientacion = (p, q, r) =>
        (q.x - p.x) * (r.y - p.y) -
        (q.y - p.y) * (r.x - p.x);
    const o1 = orientacion(a, b, c);
    const o2 = orientacion(a, b, d);
    const o3 = orientacion(c, d, a);
    const o4 = orientacion(c, d, b);
    const tolerancia = 1e-9;

    if(
        ((o1 > tolerancia && o2 < -tolerancia) ||
         (o1 < -tolerancia && o2 > tolerancia)) &&
        ((o3 > tolerancia && o4 < -tolerancia) ||
         (o3 < -tolerancia && o4 > tolerancia))
    ){
        return true;
    }

    return (Math.abs(o1) <= tolerancia && puntoSobreArista(c, a, b)) ||
        (Math.abs(o2) <= tolerancia && puntoSobreArista(d, a, b)) ||
        (Math.abs(o3) <= tolerancia && puntoSobreArista(a, c, d)) ||
        (Math.abs(o4) <= tolerancia && puntoSobreArista(b, c, d));
}

function segmentosSeCruzanEnInterior(a, b, c, d){

    const orientacion = (p, q, r) =>
        (q.x - p.x) * (r.y - p.y) -
        (q.y - p.y) * (r.x - p.x);
    const o1 = orientacion(a, b, c);
    const o2 = orientacion(a, b, d);
    const o3 = orientacion(c, d, a);
    const o4 = orientacion(c, d, b);
    const tolerancia = 1e-9;

    return ((o1 > tolerancia && o2 < -tolerancia) ||
        (o1 < -tolerancia && o2 > tolerancia)) &&
        ((o3 > tolerancia && o4 < -tolerancia) ||
        (o3 < -tolerancia && o4 > tolerancia));
}

function importarJSON(
    event
){

    const file =
        event.target.files[0];

    if(!file)
        return;

    const reader =
        new FileReader();

    reader.onload = e => {
        try{
            const datos = JSON.parse(e.target.result);
            const plano = validarDatosPlano(datos);
            const estadoAnterior = JSON.parse(serializarEstado());
            const interfazAnterior = {
                zonaTechoEnEdicion,
                mensajeZonaTecho,
                segmentoSeleccionado,
                elementoPlanoSeleccionado,
                previsualizacionDimension,
                tipoAberturaBorrador,
                recintoSeleccionado,
                recintosExpandidos: [...recintosExpandidos],
                siguienteIdElemento,
                rehacer: [...rehacer],
                historialLength: historial.length
            };
            guardarEstado();

            try{
                vertices = plano.vertices;
                segmentos = plano.segmentos;
                areas = plano.areas;
                preservarAreasImportadas = true;
                verticeActivo = plano.verticeActivo;
                coberturaPintura = plano.coberturaPintura;
                capasPintura = plano.capasPintura;
                elementosPlano = plano.elementosPlano;
                elementosDecoracion = plano.elementosDecoracion || [];
                siguienteIdDecoracion = elementosDecoracion.reduce(
                    (siguiente, elemento) => Math.max(siguiente, elemento.id + 1),
                    1
                );
                siguienteIdElemento = elementosPlano.reduce(
                    (siguiente, elemento) => Math.max(siguiente, elemento.id + 1),
                    1
                );
                zonaTechoEnEdicion = null;
                mensajeZonaTecho = "";
                segmentoSeleccionado = null;
                elementoPlanoSeleccionado = null;
                previsualizacionDimension = null;
                tipoAberturaBorrador = null;
                recintoSeleccionado = null;
                recintosExpandidos.clear();
                configurarCapasPorSeccion("dibujar");
                actualizar();
                alert("Plano importado. El archivo original no se ha modificado.");
            }catch(error){
                historial.length = interfazAnterior.historialLength;
                rehacer = interfazAnterior.rehacer;
                vertices = estadoAnterior.vertices;
                segmentos = estadoAnterior.segmentos;
                areas = estadoAnterior.areas;
                verticeActivo = estadoAnterior.verticeActivo;
                coberturaPintura = estadoAnterior.coberturaPintura;
                capasPintura = estadoAnterior.capasPintura;
                elementosPlano = estadoAnterior.elementosPlano || [];
                zonaTechoEnEdicion = interfazAnterior.zonaTechoEnEdicion;
                mensajeZonaTecho = interfazAnterior.mensajeZonaTecho;
                segmentoSeleccionado = interfazAnterior.segmentoSeleccionado;
                elementoPlanoSeleccionado = interfazAnterior.elementoPlanoSeleccionado;
                previsualizacionDimension = interfazAnterior.previsualizacionDimension;
                tipoAberturaBorrador = interfazAnterior.tipoAberturaBorrador;
                recintoSeleccionado = interfazAnterior.recintoSeleccionado;
                recintosExpandidos.clear();
                interfazAnterior.recintosExpandidos.forEach(id =>
                    recintosExpandidos.add(id)
                );
                siguienteIdElemento = interfazAnterior.siguienteIdElemento;
                actualizar();
                throw new Error(`No se pudo cargar el plano: ${error.message}`);
            }
        }catch(error){
            alert(`No se importó el plano. ${error.message}`);
        }finally{
            event.target.value = "";
        }
    };

    reader.onerror = () => {
        alert("No se pudo leer el archivo seleccionado.");
        event.target.value = "";
    };

    reader.readAsText(
        file
    );
}

function validarDatosPlano(datos){

    if(!datos || typeof datos !== "object" || Array.isArray(datos)){
        throw new Error("El archivo no contiene un objeto de plano válido.");
    }

    if(datos.formato && datos.formato !== FORMATO_PLANO){
        throw new Error("El formato del archivo no es compatible.");
    }

    const version = datos.version === undefined ? 1 : datos.version;
    if(!Number.isInteger(version) || version < 1){
        throw new Error("La versión del archivo no es válida.");
    }
    if(version > VERSION_PLANO){
        throw new Error(
            `El archivo usa la versión ${version}; esta aplicación admite hasta la ${VERSION_PLANO}.`
        );
    }

    if(!Array.isArray(datos.vertices) || datos.vertices.length === 0){
        throw new Error("Faltan los vértices del plano.");
    }
    const verticesNuevos = datos.vertices.map((vertice, indice) => {
        if(
            !vertice ||
            vertice.id !== indice ||
            !Number.isFinite(vertice.x) ||
            !Number.isFinite(vertice.y)
        ){
            throw new Error(`El vértice ${indice + 1} contiene datos no válidos.`);
        }
        return { id: indice, x: vertice.x, y: vertice.y };
    });

    if(!Array.isArray(datos.segmentos)){
        throw new Error("La lista de tramos del plano no es válida.");
    }
    const segmentosNuevos = datos.segmentos.map((segmento, indice) => {
        if(
            !segmento ||
            !Number.isInteger(segmento.desde) ||
            !Number.isInteger(segmento.hasta) ||
            !verticesNuevos[segmento.desde] ||
            !verticesNuevos[segmento.hasta] ||
            segmento.desde === segmento.hasta
        ){
            throw new Error(`El tramo ${indice + 1} tiene vértices no válidos.`);
        }

        const longitud = distanciaPuntos(
            verticesNuevos[segmento.desde],
            verticesNuevos[segmento.hasta]
        );
        if(!Number.isFinite(longitud) || longitud <= 1e-8){
            throw new Error(`El tramo ${indice + 1} tiene longitud no válida.`);
        }

        let apertura = null;
        if(segmento.apertura !== undefined && segmento.apertura !== null){
            if(
                !segmento.apertura ||
                !["puerta", "ventana"].includes(segmento.apertura.tipo)
            ){
                throw new Error(`La abertura del tramo ${indice + 1} no es válida.`);
            }
            apertura = normalizarAbertura(segmento.apertura);
            if(apertura.tipo === "puerta" &&
                (!Number.isFinite(apertura.marco) || apertura.marco < 0 ||
                    2 * apertura.marco >= longitud || apertura.marco >= apertura.altura)){
                throw new Error(`El marco de la puerta del tramo ${indice + 1} no es válido.`);
            }
        }

        return {
            desde: segmento.desde,
            hasta: segmento.hasta,
            dir: typeof segmento.dir === "string" ? segmento.dir : "AUTO",
            len: longitud,
            ...(apertura ? { apertura } : {})
        };
    });

    if(!Array.isArray(datos.areas)){
        throw new Error("La lista de recintos del plano no es válida.");
    }
    const areasNuevas = datos.areas.map((area, indice) => {
        if(
            !area ||
            !Array.isArray(area.vertices) ||
            area.vertices.length < 3 ||
            area.vertices.some(id =>
                !Number.isInteger(id) || !verticesNuevos[id]
            )
        ){
            throw new Error(`El recinto ${indice + 1} contiene vértices no válidos.`);
        }

        if(
            area.height !== undefined &&
            area.height !== null &&
            (!Number.isFinite(area.height) || area.height <= 0)
        ){
            throw new Error(`La altura del recinto ${indice + 1} no es válida.`);
        }
        const zonas = area.ceilingSteps === undefined ? [] : area.ceilingSteps;
        if(
            !Array.isArray(zonas) ||
            zonas.some(zona =>
                !zona ||
                !Number.isFinite(zona.height) ||
                zona.height <= 0 ||
                !Array.isArray(zona.vertices) ||
                zona.vertices.length < 3 ||
                zona.vertices.some(punto =>
                    !punto ||
                    !Number.isFinite(punto.x) ||
                    !Number.isFinite(punto.y)
                )
            )
        ){
            throw new Error(`Los escalones de techo del recinto ${indice + 1} no son válidos.`);
        }

        return {
            id: typeof area.id === "string" ? area.id : area.vertices.join("-"),
            vertices: [...area.vertices],
            area: Number.isFinite(area.area) ? area.area : 0,
            height: area.height === undefined ? null : area.height,
            ceilingSteps: zonas.map(zona => ({
                height: zona.height,
                vertices: zona.vertices.map(punto => ({
                    x: punto.x,
                    y: punto.y
                }))
            })),
            paintSelection: area.paintSelection || null,
            paintDetails: area.paintDetails
                ? normalizarDetallesPintura(area.paintDetails)
                : {}
        };
    });

    const verticeActivo = datos.verticeActivo === undefined
        ? 0
        : datos.verticeActivo;
    if(
        !Number.isInteger(verticeActivo) ||
        !verticesNuevos[verticeActivo]
    ){
        throw new Error("El vértice activo no pertenece al plano.");
    }
    const cobertura = datos.coberturaPintura === undefined
        ? 10
        : datos.coberturaPintura;
    const capas = datos.capasPintura === undefined
        ? 2
        : datos.capasPintura;
    if(!Number.isFinite(cobertura) || cobertura <= 0){
        throw new Error("El rendimiento de pintura debe ser mayor que cero.");
    }
    if(!Number.isInteger(capas) || capas <= 0){
        throw new Error("El número de capas de pintura no es válido.");
    }

    const origenElementos = datos.elementosPlano === undefined
        ? []
        : datos.elementosPlano;
    if(!Array.isArray(origenElementos)){
        throw new Error("La lista de instalaciones no es válida.");
    }
    const idsElementos = new Set();
    const elementosNuevos = origenElementos.map(elemento => {
        if(
            !elemento ||
            !Number.isInteger(elemento.id) ||
            elemento.id < 1 ||
            idsElementos.has(elemento.id) ||
            !["radiador", "agua", "desague", "enchufe", "interruptor", "otro"]
                .includes(elemento.tipo) ||
            !Number.isInteger(elemento.desde) ||
            !Number.isInteger(elemento.hasta) ||
            !segmentosNuevos.some(segmento =>
                (segmento.desde === elemento.desde && segmento.hasta === elemento.hasta) ||
                (segmento.desde === elemento.hasta && segmento.hasta === elemento.desde)
            ) ||
            !Number.isFinite(elemento.posicion) ||
            elemento.posicion < 0 ||
            elemento.posicion > 1 ||
            (elemento.altura !== undefined &&
                elemento.altura !== null &&
                (!Number.isFinite(elemento.altura) || elemento.altura < 0)) ||
            !Number.isInteger(elemento.cantidad) ||
            elemento.cantidad < 1 ||
            (elemento.roomId !== undefined &&
                elemento.roomId !== null &&
                typeof elemento.roomId !== "string") ||
            (elemento.nota !== undefined && typeof elemento.nota !== "string")
        ){
            throw new Error("Hay una instalación con datos no válidos o sin tramo.");
        }
        idsElementos.add(elemento.id);
        return {
            id: elemento.id,
            tipo: elemento.tipo,
            desde: elemento.desde,
            hasta: elemento.hasta,
            posicion: elemento.posicion,
            altura: elemento.altura === undefined ? null : elemento.altura,
            cantidad: elemento.cantidad,
            nota: elemento.nota || "",
            roomId: elemento.roomId || null
        };
    });

    const origenDecoracion = datos.elementosDecoracion === undefined
        ? []
        : datos.elementosDecoracion;
    if(!Array.isArray(origenDecoracion)){
        throw new Error("La lista de elementos de decoración no es válida.");
    }
    const idsDecoracion = new Set();
    const decoracionNueva = origenDecoracion.map(elemento => {
        if(!elemento ||
            !Number.isInteger(elemento.id) ||
            elemento.id < 1 ||
            idsDecoracion.has(elemento.id) ||
            typeof elemento.nombre !== "string" ||
            !elemento.nombre.trim() ||
            !Number.isFinite(elemento.ancho) ||
            elemento.ancho <= 0 ||
            !Number.isFinite(elemento.alto) ||
            elemento.alto <= 0 ||
            !Number.isFinite(elemento.x) ||
            !Number.isFinite(elemento.y) ||
            !["rectangular", "redondo", "ovalado", "triangular", "trapezoidal", "pentagonal", "libre"].includes(elemento.forma)){
            throw new Error("Hay un elemento de decoración con datos no válidos.");
        }
        idsDecoracion.add(elemento.id);
        return {
            id: elemento.id,
            nombre: elemento.nombre.trim(),
            ancho: elemento.ancho,
            alto: elemento.alto,
            forma: elemento.forma,
            color: /^#[0-9a-f]{6}$/i.test(elemento.color)
                ? elemento.color
                : "#2563eb",
            rotacion: Number.isFinite(elemento.rotacion)
                ? elemento.rotacion
                : 0,
            puntos: Array.isArray(elemento.puntos)
                ? elemento.puntos.filter(punto =>
                    punto &&
                    Number.isFinite(punto.x) &&
                    Number.isFinite(punto.y)
                ).map(punto => ({ x: punto.x, y: punto.y }))
                : null,
            potencia: typeof elemento.potencia === "string"
                ? elemento.potencia.slice(0, 40)
                : "",
            fechaCompra: typeof elemento.fechaCompra === "string"
                ? elemento.fechaCompra.slice(0, 10)
                : "",
            tienda: typeof elemento.tienda === "string"
                ? elemento.tienda.slice(0, 160)
                : "",
            tara: typeof elemento.tara === "string"
                ? elemento.tara.slice(0, 40)
                : "",
            notas: typeof elemento.notas === "string"
                ? elemento.notas.slice(0, 500)
                : "",
            x: elemento.x,
            y: elemento.y
        };
    });

    return {
        vertices: verticesNuevos,
        segmentos: segmentosNuevos,
        areas: areasNuevas,
        verticeActivo,
        coberturaPintura: cobertura,
        capasPintura: capas,
        elementosPlano: elementosNuevos,
        elementosDecoracion: decoracionNueva
    };
}

function crearDatosExportacion(){

    return {

        formato: FORMATO_PLANO,
        version: VERSION_PLANO,
        exportadoEn: new Date().toISOString(),
        vertices,
        segmentos,
        areas,
        verticeActivo,
        coberturaPintura,
        capasPintura,
        elementosPlano,
        elementosDecoracion

    };
}

function exportarJSON(){

    const datos = crearDatosExportacion();

    const blob = new Blob(

        [
            JSON.stringify(
                datos,
                null,
                2
            )
        ],

        {
            type:
            "application/json"
        }

    );

    const url =
        URL.createObjectURL(
            blob
        );

    const a =
        document.createElement(
            "a"
        );

    a.href = url;

    const marcaTiempo = new Date().toISOString()
        .replace(/[-:]/g, "")
        .replace(/\.\d{3}Z$/, "Z");
    a.download = `plano-${marcaTiempo}.json`;

    a.click();

    setTimeout(() => URL.revokeObjectURL(url), 1000);

}

function crearDatosParaCompartir(){

    actualizar();

    const datos = {
        formato: FORMATO_PLANO,
        version: VERSION_PLANO,
        vertices,
        segmentos,
        areas,
        verticeActivo,
        coberturaPintura,
        capasPintura,
        elementosPlano,
        elementosDecoracion,
        diagnostico: {
            formato: FORMATO_PLANO,
            version: VERSION_PLANO,
            generadoEn: new Date().toISOString(),
            resumen: {
                superficieTotal: calcularAreaTotal(),
                longitudMuros: calcularLongitudMuros(),
                numeroRecintos: areas.length,
                numeroPuertas: segmentos.filter(segmento =>
                    segmento.apertura &&
                    segmento.apertura.tipo === "puerta"
                ).length,
                numeroVentanas: segmentos.filter(segmento =>
                    segmento.apertura &&
                    segmento.apertura.tipo === "ventana"
                ).length,
                numeroInstalaciones: elementosPlano.length
            },
            vertices: vertices.map(vertice => ({ ...vertice })),
            tramos: segmentos.map((segmento, indice) => {
                const desde = vertices[segmento.desde];
                const hasta = vertices[segmento.hasta];
                return {
                    numero: indice + 1,
                    direccion: segmento.dir,
                    longitud: segmento.len,
                    desde: desde
                        ? { ...desde }
                        : { id: segmento.desde, invalido: true },
                    hasta: hasta
                        ? { ...hasta }
                        : { id: segmento.hasta, invalido: true },
                    apertura: segmento.apertura
                        ? { ...segmento.apertura }
                        : null
                };
            }),
            recintos: areas.map(recinto => ({
                id: recinto.id,
                superficie: recinto.area,
                alturaGeneral: recinto.height,
                vertices: recinto.vertices.map(id => ({
                    ...vertices[id]
                })),
                zonasTecho: recinto.ceilingSteps.map(zona => ({
                    altura: zona.height,
                    superficie: areaDePuntos(zona.vertices),
                    vertices: zona.vertices.map(punto => ({ ...punto }))
                })),
                volumen: recinto.volume,
                superficiePintable: recinto.paintArea,
                superficieTecho: recinto.ceilingSurface,
                seleccionPintura: {
                    techo: recinto.paintSelection.ceiling,
                    paredes: (recinto.paintWalls || []).map(pared => ({
                        longitud: pared.length,
                        superficie: pared.surface,
                        seleccionada: pared.selected,
                        tramos: pared.edges
                    }))
                },
                errorZona: recinto.errorZona
            })),
            verticeActivo: vertices[verticeActivo]
                ? { ...vertices[verticeActivo] }
                : { id: verticeActivo, invalido: true },
            pintura: {
                coberturaPorLitro: coberturaPintura,
                capas: capasPintura
            },
            vista: {
                zoom: zoomPlano,
                desplazamiento: { ...desplazamientoPlano }
            },
            edicionZonaTecho: zonaTechoEnEdicion
                ? JSON.parse(JSON.stringify(zonaTechoEnEdicion))
                : null
        }
    };

    return datos;
}


function exportarPNG(){
    alert("Exportar PNG pendiente");
}

function exportarSVG(){
    alert("Exportar SVG pendiente");
}

function activarModoCerrar(){

    modoCerrar = !modoCerrar;

    actualizarBotonCerrar();
}

function actualizarBotonCerrar(){

    const btn =
        document.getElementById(
            "btnCerrarRecinto"
        );

    btn.textContent =
        modoCerrar
            ? "Selecciona el vértice de cierre"
            : "🔗 Conectar vértices";

    btn.classList.toggle(
        "activo-cierre",
        modoCerrar
    );

    btn.setAttribute("aria-pressed", modoCerrar);
}

function toggleVertices(){

    if(zonaTechoEnEdicion){
        alert("Termina o cancela la zona de techo antes de ocultar los vértices");
        return;
    }

    mostrarVertices =
        !mostrarVertices;
    document.querySelector('[data-plan-layer="vertices"]').checked = mostrarVertices;

    actualizar();

}


// =====================================================
// LISTENERS
// =====================================================

document.getElementById("btnZoomIn").addEventListener("click", () => {
    aplicarZoom(1.2);
});
document.getElementById("btnZoomOut").addEventListener("click", () => {
    aplicarZoom(1 / 1.2);
});
document.getElementById("btnZoomFit").addEventListener(
    "click",
    ajustarPlanoCompleto
);
document.getElementById("btnVolverPlanoCompleto").addEventListener(
    "click",
    volverVistaCompleta
);
document.getElementById("btnEnfocarRecinto").addEventListener("click", () => {
    if(recintoSeleccionado)
        enfocarRecinto(recintoSeleccionado);
});

svg.addEventListener("wheel", event => {
    event.preventDefault();
    aplicarZoom(
        event.deltaY < 0 ? 1.15 : 1 / 1.15,
        puntoSvgDesdeEvento(event)
    );
}, { passive: false });

svg.addEventListener("pointerdown", event => {
    if(decoracionSeleccionada !== null &&
        !event.target.closest("[data-decoration-id], [data-decoration-rotation]")){
        decoracionSeleccionada = null;
        actualizarListaDecoracion();
        dibujar();
    }
    if(
        event.pointerType !== "mouse" ||
        event.button !== 0 ||
        zonaTechoEnEdicion ||
        !transformacionPlano ||
        event.target.closest("circle, [data-segment-index], [data-decoration-id], [data-decoration-rotation]")
    ){
        return;
    }

    arrastrePlano = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        panX: desplazamientoPlano.x,
        panY: desplazamientoPlano.y,
        movido: false
    };
    svg.classList.add("is-panning");
});

svg.addEventListener("pointermove", event => {
    if(arrastreDecoracion && event.pointerId === arrastreDecoracion.pointerId &&
        transformacionPlano){
        const punto = puntoSvgDesdeEvento(event);
        const mundo = {
            x: transformacionPlano.minX +
                (punto.x - 80 - transformacionPlano.desplazamientoX) /
                    transformacionPlano.escala,
            y: transformacionPlano.minY +
                (620 + transformacionPlano.desplazamientoY - punto.y) /
                    transformacionPlano.escala
        };
        const elemento = elementosDecoracion.find(item =>
            item.id === arrastreDecoracion.id
        );
        if(elemento){
            if(!arrastreDecoracion.historico){
                guardarEstado();
                arrastreDecoracion.historico = true;
            }
            elemento.x = mundo.x - arrastreDecoracion.offsetX;
            elemento.y = mundo.y - arrastreDecoracion.offsetY;
            dibujar();
        }
        return;
    }
    if(!arrastrePlano || event.pointerId !== arrastrePlano.pointerId)
        return;

    const rect = svg.getBoundingClientRect();
    if(rect.width <= 0 || rect.height <= 0)
        return;

    const dx = (event.clientX - arrastrePlano.x) * 900 / rect.width;
    const dy = (event.clientY - arrastrePlano.y) * 700 / rect.height;
    if(!arrastrePlano.movido && Math.hypot(dx, dy) < 3)
        return;

    arrastrePlano.movido = true;
    if(!svg.hasPointerCapture(event.pointerId))
        svg.setPointerCapture(event.pointerId);
    desplazamientoPlano.x = arrastrePlano.panX + dx;
    desplazamientoPlano.y = arrastrePlano.panY + dy;
    dibujar();
});

function terminarArrastreDecoracion(event){
    if(!arrastreDecoracion || event.pointerId !== arrastreDecoracion.pointerId)
        return;
    arrastreDecoracion = null;
    if(svg.hasPointerCapture(event.pointerId))
        svg.releasePointerCapture(event.pointerId);
    actualizarListaDecoracion();
}

svg.addEventListener("pointerup", terminarArrastreDecoracion);
svg.addEventListener("pointercancel", terminarArrastreDecoracion);

function terminarArrastrePlano(event){

    if(!arrastrePlano || event.pointerId !== arrastrePlano.pointerId)
        return;

    const movido = arrastrePlano.movido;
    arrastrePlano = null;
    svg.classList.remove("is-panning");
    if(svg.hasPointerCapture(event.pointerId))
        svg.releasePointerCapture(event.pointerId);

    if(movido){
        ignorarClickTrasArrastre = true;
        setTimeout(() => {
            ignorarClickTrasArrastre = false;
        }, 0);
    }
}

svg.addEventListener("pointerup", terminarArrastrePlano);
svg.addEventListener("pointercancel", terminarArrastrePlano);
svg.addEventListener("click", event => {
    if(ignorarClickTrasArrastre || zonaTechoEnEdicion)
        return;

    const objetivoRecinto = event.target.closest("[data-room-id]");
    if(!objetivoRecinto){
        ultimoClicRecinto = null;
        return;
    }

    const roomId = objetivoRecinto.getAttribute("data-room-id");
    const ahora = Date.now();
    if(
        ultimoClicRecinto &&
        ultimoClicRecinto.roomId === roomId &&
        ahora - ultimoClicRecinto.tiempo < 450
    ){
        ultimoClicRecinto = null;
        event.preventDefault();
        event.stopPropagation();
        enfocarRecinto(roomId);
        return;
    }

    ultimoClicRecinto = { roomId, tiempo: ahora };
}, true);
svg.addEventListener("click", event => {
    if(ignorarClickTrasArrastre){
        ignorarClickTrasArrastre = false;
        event.preventDefault();
        event.stopPropagation();
    }
}, true);

svg.addEventListener("click", event => {
    if(!zonaTechoEnEdicion || event.target.closest("circle"))
        return;

    if(zonaTechoEnEdicion.closed){
        mensajeZonaTecho = "El contorno ya está cerrado.";
        actualizarAlturas();
        return;
    }

    if(!transformacionPlano)
        return;

    const puntoSvg = puntoSvgDesdeEvento(event);
    let punto = {
        x: transformacionPlano.minX +
            (puntoSvg.x - 80 - transformacionPlano.desplazamientoX) /
                transformacionPlano.escala,
        y: transformacionPlano.minY +
            (620 + transformacionPlano.desplazamientoY - puntoSvg.y) /
                transformacionPlano.escala
    };
    const recinto = areas.find(area =>
        area.id === zonaTechoEnEdicion.areaId
    );

    if(recinto){
        punto = ajustarPuntoAlContorno(punto, puntosDelRecinto(recinto));
    }

    if(!recinto || !puntoDentroDePoligono(punto, puntosDelRecinto(recinto))){
        mensajeZonaTecho = "El punto debe quedar dentro del recinto seleccionado.";
        actualizarAlturas();
        return;
    }

    if(zonaTechoEnEdicion.points.some(actual =>
        distanciaPuntos(actual, punto) < 1e-5
    )){
        return;
    }

    const ultimo = zonaTechoEnEdicion.points[zonaTechoEnEdicion.points.length - 1];
    if(ultimo && !segmentoDentroDePoligono(
        ultimo, punto, puntosDelRecinto(recinto)
    )){
        mensajeZonaTecho = "El tramo debe permanecer dentro del recinto.";
        actualizarAlturas();
        return;
    }
    zonaTechoEnEdicion.points.push(punto);
    mensajeZonaTecho = "";
    actualizar();
});

function ajustarPuntoAlContorno(punto, contorno){

    let mejorPunto = punto;
    let mejorDistancia = 0.08;

    for(let i = 0; i < contorno.length; i++){
        const a = contorno[i];
        const b = contorno[(i + 1) % contorno.length];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const longitudCuadrada = dx * dx + dy * dy;
        if(longitudCuadrada === 0)
            continue;

        const t = Math.max(0, Math.min(1,
            ((punto.x - a.x) * dx + (punto.y - a.y) * dy) /
            longitudCuadrada
        ));
        const candidato = {
            x: a.x + t * dx,
            y: a.y + t * dy
        };
        const distancia = distanciaPuntos(punto, candidato);
        if(distancia < mejorDistancia){
            mejorDistancia = distancia;
            mejorPunto = candidato;
        }
    }

    return mejorPunto;
}

document
    .getElementById(
        "importarJson"
    )
    .addEventListener(
        "change",
        importarJSON
    );

document.getElementById("listaAlturas").addEventListener("change", gestionarCambioAlturas);
function resaltarParedDesdeOpcion(opcion){
    const campo = opcion
        ? opcion.matches("[data-paint-wall]")
            ? opcion
            : opcion.querySelector("[data-paint-wall]")
        : null;
    const siguiente = campo
        ? { roomId: campo.dataset.roomId, key: campo.dataset.paintWall }
        : null;
    if((paredResaltada && `${paredResaltada.roomId}|${paredResaltada.key}`) ===
        (siguiente && `${siguiente.roomId}|${siguiente.key}`))
        return;
    paredResaltada = siguiente;
    dibujar();
}

document.getElementById("listaAlturas").addEventListener("mouseover", event => {
    const opcion = event.target.closest(".wall-paint-choice, [data-paint-wall-row]");
    if(opcion && !opcion.contains(event.relatedTarget))
        resaltarParedDesdeOpcion(opcion);
});
document.getElementById("listaAlturas").addEventListener("mouseout", event => {
    const opcion = event.target.closest(".wall-paint-choice, [data-paint-wall-row]");
    if(opcion && !opcion.contains(event.relatedTarget))
        resaltarParedDesdeOpcion(null);
});
document.getElementById("listaAlturas").addEventListener("focusin", event => {
    resaltarParedDesdeOpcion(event.target.closest(".wall-paint-choice, [data-paint-wall-row]"));
});
document.getElementById("listaAlturas").addEventListener("focusout", event => {
    if(event.target.closest(".wall-paint-choice, [data-paint-wall-row]") &&
        !event.target.closest(".wall-paint-choice, [data-paint-wall-row]").contains(event.relatedTarget))
        resaltarParedDesdeOpcion(null);
});
document.getElementById("listaAlturas").addEventListener("input", event => {
    const meta = event.target.closest(".wall-paint-meta");
    if(!meta)
        return;
    if(event.target.dataset.wallField === "color" &&
        /^#[0-9a-f]{6}$/i.test(event.target.value.trim())){
        const valor = event.target.value.trim().toUpperCase();
        const picker = meta.querySelector('[data-wall-field="color-picker"]');
        const swatch = meta.querySelector("[data-wall-swatch]");
        if(picker)
            picker.value = valor;
        if(swatch)
            swatch.style.setProperty("--wall-color", valor);
    }
    if(event.target.dataset.wallField === "color-picker"){
        const hex = meta.querySelector('[data-wall-field="color"]');
        const swatch = meta.querySelector("[data-wall-swatch]");
        if(hex)
            hex.value = event.target.value.toUpperCase();
        if(swatch)
            swatch.style.setProperty("--wall-color", event.target.value.toUpperCase());
    }
});
document.getElementById("listaAlturas").addEventListener("change", event => {
    const techoMeta = event.target.closest(".ceiling-paint-meta");
    if(techoMeta){
        const roomId = techoMeta.dataset.roomId;
        const area = areas.find(recinto => recinto.id === roomId);
        if(!area)
            return;
        if(event.target.dataset.wallField === "color"){
            if(!/^#[0-9a-f]{6}$/i.test(event.target.value.trim())){
                alert("Introduce un color HEX válido, por ejemplo #FFFFFF.");
                actualizarAlturas();
                return;
            }
            const swatch = techoMeta.querySelector("[data-wall-swatch]");
            if(swatch)
                swatch.style.setProperty("--wall-color", event.target.value.trim().toUpperCase());
        }
        if(event.target.dataset.wallField === "color-picker"){
            const hex = techoMeta.querySelector('[data-wall-field="color"]');
            const swatch = techoMeta.querySelector("[data-wall-swatch]");
            if(hex)
                hex.value = event.target.value.toUpperCase();
            if(swatch)
                swatch.style.setProperty("--wall-color", event.target.value.toUpperCase());
        }
        guardarEstado();
        area.paintDetails = normalizarDetallesPintura(area.paintDetails);
        const actual = area.paintDetails.techo || {
            color: "",
            tienda: "",
            fecha: "",
            notas: ""
        };
        const hex = techoMeta.querySelector('[data-wall-field="color"]');
        const tienda = techoMeta.querySelector('[data-wall-field="tienda"]');
        const fecha = techoMeta.querySelector('[data-wall-field="fecha"]');
        const notas = techoMeta.querySelector('[data-wall-field="notas"]');
        actual.color = hex ? hex.value.trim().toUpperCase() : "";
        actual.tienda = tienda ? tienda.value.trim() : "";
        actual.fecha = fecha ? fecha.value : "";
        actual.notas = notas ? notas.value.trim() : "";
        area.paintDetails.techo = actual;
        dibujar();
        return;
    }
    const meta = event.target.closest(".wall-paint-meta");
    if(!meta)
        return;

    const roomId = meta.dataset.roomId;
    const wallKey = meta.dataset.paintWallMeta;
    const area = areas.find(recinto => recinto.id === roomId);
    if(!area)
        return;

    if(event.target.dataset.wallField === "color"){
        const valor = event.target.value.trim();
        if(!/^#[0-9a-f]{6}$/i.test(valor)){
            alert("Introduce un color HEX válido, por ejemplo #FFFFFF.");
            actualizarAlturas();
            return;
        }
        const picker = meta.querySelector('[data-wall-field="color-picker"]');
        const swatch = meta.querySelector("[data-wall-swatch]");
        if(picker)
            picker.value = valor;
        if(swatch)
            swatch.style.setProperty("--wall-color", valor.toUpperCase());
    }
    if(event.target.dataset.wallField === "color-picker"){
        const hex = meta.querySelector('[data-wall-field="color"]');
        const swatch = meta.querySelector("[data-wall-swatch]");
        if(hex)
            hex.value = event.target.value.toUpperCase();
        if(swatch)
            swatch.style.setProperty("--wall-color", event.target.value.toUpperCase());
    }

    guardarEstado();
    area.paintDetails = normalizarDetallesPintura(area.paintDetails);
    const actual = area.paintDetails[wallKey] || {
        color: "",
        tienda: "",
        fecha: "",
        notas: ""
    };
    const hex = meta.querySelector('[data-wall-field="color"]');
    const tienda = meta.querySelector('[data-wall-field="tienda"]');
    const fecha = meta.querySelector('[data-wall-field="fecha"]');
    const notas = meta.querySelector('[data-wall-field="notas"]');
    actual.color = hex ? hex.value.trim().toUpperCase() : "";
    actual.tienda = tienda ? tienda.value.trim() : "";
    actual.fecha = fecha ? fecha.value : "";
    actual.notas = notas ? notas.value.trim() : "";
    area.paintDetails[wallKey] = normalizarDetallesPintura({
        [wallKey]: actual
    })[wallKey];
    dibujar();
});
document.getElementById("listaAlturas").addEventListener("click", event => {
    const botonPared = event.target.closest("[data-save-wall-paint]");
    if(botonPared){
        event.preventDefault();
        event.stopPropagation();
        const roomId = botonPared.dataset.roomId;
        const wallKey = botonPared.dataset.saveWallPaint;
        const area = areas.find(recinto => recinto.id === roomId);
        const meta = botonPared.closest(".wall-paint-meta");
        if(!area || !meta)
            return;
        guardarEstado();
        area.paintDetails = normalizarDetallesPintura(area.paintDetails);
        const actual = area.paintDetails[wallKey] || {
            color: "",
            tienda: "",
            fecha: "",
            notas: ""
        };
        const hex = meta.querySelector('[data-wall-field="color"]');
        const tienda = meta.querySelector('[data-wall-field="tienda"]');
        const fecha = meta.querySelector('[data-wall-field="fecha"]');
        const notas = meta.querySelector('[data-wall-field="notas"]');
        actual.color = hex ? hex.value.trim().toUpperCase() : "";
        actual.tienda = tienda ? tienda.value.trim() : "";
        actual.fecha = fecha ? fecha.value : "";
        actual.notas = notas ? notas.value.trim() : "";
        area.paintDetails[wallKey] = actual;
        dibujar();
        return;
    }
    const botonTecho = event.target.closest("[data-save-ceiling-paint]");
    if(botonTecho){
        event.preventDefault();
        event.stopPropagation();
        const roomId = botonTecho.dataset.roomId;
        const area = areas.find(recinto => recinto.id === roomId);
        const meta = botonTecho.closest(".ceiling-paint-meta");
        if(!area || !meta)
            return;
        guardarEstado();
        area.paintDetails = normalizarDetallesPintura(area.paintDetails);
        const actual = area.paintDetails.techo || {
            color: "",
            tienda: "",
            fecha: "",
            notas: ""
        };
        const hex = meta.querySelector('[data-wall-field="color"]');
        const tienda = meta.querySelector('[data-wall-field="tienda"]');
        const fecha = meta.querySelector('[data-wall-field="fecha"]');
        const notas = meta.querySelector('[data-wall-field="notas"]');
        actual.color = hex ? hex.value.trim().toUpperCase() : "";
        actual.tienda = tienda ? tienda.value.trim() : "";
        actual.fecha = fecha ? fecha.value : "";
        actual.notas = notas ? notas.value.trim() : "";
        area.paintDetails.techo = actual;
        dibujar();
    }
});
document.getElementById("listaAlturas").addEventListener("dblclick", event => {
    const abertura = event.target.closest(".room-opening-button");
    if(abertura){
        if(Date.now() < suppressAberturaClickHasta)
            return;
        event.preventDefault();
        event.stopPropagation();
        suppressAberturaClickHasta = Date.now() + 600;
        if(abertura.dataset.segmentIndex !== undefined)
            editarAberturaDesdePlano(Number(abertura.dataset.segmentIndex));
        if(abertura.dataset.planElementId !== undefined)
            editarElementoPlano(Number(abertura.dataset.planElementId));
    }
});
document.getElementById("listaAlturas").addEventListener("click", event => {
    const tarjeta = event.target.closest(".room-height-card");
    const encabezado = event.target.closest(".room-height-heading");
    if(tarjeta && encabezado){
        if(!tarjeta.open){
            event.preventDefault();
            seleccionarRecinto(tarjeta.dataset.roomId, false);
        }else if(recintoEnfocado === tarjeta.dataset.roomId){
            volverVistaCompleta();
        }
        return;
    }
    if(seccionTrabajo === "pintura" && tarjeta &&
        tarjeta.open &&
        recintoSeleccionado !== tarjeta.dataset.roomId){
        recintoSeleccionado = tarjeta.dataset.roomId;
        dibujar();
    }
    const agregar = event.target.closest(".btn-add-zone");
    if(agregar){
        iniciarZonaTecho(agregar.dataset.roomId);
        return;
    }

    const eliminar = event.target.closest(".remove-zone-button");
    if(eliminar){
        eliminarZonaTecho(
            eliminar.dataset.roomId,
            Number(eliminar.dataset.zoneIndex)
        );
        return;
    }

    const seleccionarTodoElRecinto =
        event.target.closest(".room-select-all-paint");
    if(seleccionarTodoElRecinto){
        seleccionarTodasLasSuperficiesRecinto(
            seleccionarTodoElRecinto.dataset.roomId
        );
        return;
    }

    const seleccionarParedes = event.target.closest(".room-select-walls");
    if(seleccionarParedes){
        seleccionarTodasLasParedes(seleccionarParedes.dataset.roomId);
        return;
    }

    const abertura = event.target.closest(".room-opening-button");
    if(abertura){
        if(Date.now() < suppressAberturaClickHasta)
            return;
        const dataset = { ...abertura.dataset };
        setTimeout(() => {
            if(Date.now() < suppressAberturaClickHasta)
                return;
            if(dataset.segmentIndex !== undefined)
                seleccionarSegmento(Number(dataset.segmentIndex), false);
            if(dataset.planElementId !== undefined){
                elementoPlanoResaltado = Number(dataset.planElementId);
                dibujar();
            }
        }, 180);
    }
});
document.getElementById("segmentoSeleccionado").addEventListener(
    "click",
    event => {
        if(event.target.closest("#deseleccionarSegmento")){
            limpiarSeleccionSegmento();
        }
    }
);
document.getElementById("editorAbertura").addEventListener("change", event => {
    if(event.target.id === "tipoAbertura"){
        cambiarTipoAbertura(
            event.target.value || (
                segmentos[segmentoSeleccionado] &&
                segmentos[segmentoSeleccionado].apertura
                    ? "pared"
                    : null
            )
        );
    }
});
document.getElementById("editorAbertura").addEventListener("input", event => {
    if(event.target.id === "marcoPuerta" || event.target.id === "alturaAbertura")
        actualizarMedidasMarco();
});
document.getElementById("editorAbertura").addEventListener("click", event => {
    if(event.target.closest("#guardarAbertura")){
        guardarAberturaSeleccionada();
        return;
    }

    if(event.target.closest("#quitarAbertura")){
        tipoAberturaBorrador = "pared";
        guardarAberturaSeleccionada();
    }
});
document.getElementById("editorDimensiones").addEventListener("click", event => {
    if(event.target.closest("#previsualizarDimension")){
        previsualizarCambioDimension();
    }else if(event.target.closest("#aplicarDimension")){
        aplicarCambioDimension();
    }else if(event.target.closest("#cancelarDimension")){
        previsualizacionDimension = null;
        actualizarAberturas();
        dibujar();
    }
});
document.getElementById("editorDimensiones").addEventListener("input", event => {
    if(!previsualizacionDimension ||
        !["longitudTramoSeleccionado", "extremoDimension"].includes(event.target.id))
        return;
    previsualizacionDimension = null;
    document.querySelector("#editorDimensiones .dimension-preview-status").remove();
    document.getElementById("aplicarDimension").remove();
    document.getElementById("cancelarDimension").remove();
    dibujar();
});
document.getElementById("editorElementoPlano").addEventListener("click", event => {
    if(event.target.closest("#guardarElementoPlano")){
        guardarElementoPlano();
    }else if(event.target.closest("#cancelarEdicionElemento")){
        elementoPlanoSeleccionado = null;
        actualizarElementosPlano();
    }
});
document.getElementById("listaElementosPlano").addEventListener("click", event => {
    const editar = event.target.closest("[data-edit-element]");
    if(editar){
        editarElementoPlano(Number(editar.dataset.editElement));
        return;
    }

    const eliminar = event.target.closest("[data-remove-element]");
    if(eliminar){
        eliminarElementoPlano(Number(eliminar.dataset.removeElement));
    }
});
document.getElementById("coberturaPintura").addEventListener(
    "change",
    actualizarConfiguracionPintura
);
document.getElementById("capasPintura").addEventListener(
    "change",
    actualizarConfiguracionPintura
);
document.getElementById("btnPintarTodoElPlano").addEventListener(
    "click",
    seleccionarTodasLasSuperficies
);
document.querySelectorAll(".workspace-tab").forEach(boton => {
    boton.addEventListener("click", () => {
        seleccionarSeccionTrabajo(boton.dataset.workspace);
    });
});
document.querySelectorAll("[data-decoration-template]").forEach(boton => {
    boton.addEventListener("click", () => {
        crearElementoDecoracion(
            boton.dataset.name,
            Number(boton.dataset.width),
            Number(boton.dataset.height),
            boton.dataset.shape,
            boton.dataset.color
        );
    });
});
const dialogoDecoracion = document.getElementById("dialogoDecoracion");
document.getElementById("abrirDecoracionPersonalizada").addEventListener("click", () => {
    dialogoDecoracion.showModal();
    document.getElementById("decoracionNombre").focus();
});
document.getElementById("cerrarDecoracion").addEventListener("click", () => {
    dialogoDecoracion.close();
});
function renderizarEditorLibre(){
    const svgLibre = document.getElementById("decoracionLibrePlano");
    svgLibre.innerHTML =
        '<rect x="0" y="0" width="300" height="220" fill="#f8fafc" stroke="#dbe4f0"/>';
    if(decoracionLibrePuntos.length){
        const poly = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
        poly.setAttribute(
            "points",
            decoracionLibrePuntos.map(punto => `${punto.x},${punto.y}`).join(" ")
        );
        poly.setAttribute("fill", "none");
        poly.setAttribute("stroke", "#2563eb");
        poly.setAttribute("stroke-width", "3");
        svgLibre.appendChild(poly);
        decoracionLibrePuntos.forEach((punto, indice) => {
            const circulo = document.createElementNS("http://www.w3.org/2000/svg", "circle");
            circulo.setAttribute("cx", String(punto.x));
            circulo.setAttribute("cy", String(punto.y));
            circulo.setAttribute("r", indice === decoracionLibrePuntos.length - 1 ? "6" : "4");
            circulo.setAttribute("fill", indice === 0 ? "#16a34a" : "#2563eb");
            svgLibre.appendChild(circulo);
        });
    }
}

function anadirTrazoLibre(){
    const longitud = Number(document.getElementById("decoracionLibreLongitud").value);
    if(!Number.isFinite(longitud) || longitud <= 0)
        return;
    if(!decoracionLibrePuntos.length)
        decoracionLibrePuntos.push({ x: 150, y: 170 });
    const actual = decoracionLibrePuntos[decoracionLibrePuntos.length - 1];
    const delta = longitud * 30;
    const siguiente = { ...actual };
    if(decoracionLibreDireccion === "R") siguiente.x += delta;
    if(decoracionLibreDireccion === "L") siguiente.x -= delta;
    if(decoracionLibreDireccion === "U") siguiente.y -= delta;
    if(decoracionLibreDireccion === "D") siguiente.y += delta;
    siguiente.x = Math.max(10, Math.min(290, siguiente.x));
    siguiente.y = Math.max(10, Math.min(210, siguiente.y));
    decoracionLibrePuntos.push(siguiente);
    renderizarEditorLibre();
}

document.getElementById("decoracionForma").addEventListener("change", event => {
    const libre = event.target.value === "libre";
    document.getElementById("decoracionLibreEditor").hidden = !libre;
    document.getElementById("decoracionAncho").closest(".decoration-fields")
        .hidden = libre;
    if(libre){
        decoracionLibrePuntos = [{ x: 150, y: 170 }];
        renderizarEditorLibre();
    }
});
document.querySelectorAll("[data-decoration-direction]").forEach(boton => {
    boton.addEventListener("click", () => {
        decoracionLibreDireccion = boton.dataset.decorationDirection;
        document.querySelectorAll("[data-decoration-direction]").forEach(opcion => {
            const activa = opcion === boton;
            opcion.classList.toggle("active", activa);
            opcion.setAttribute("aria-pressed", String(activa));
        });
    });
});
document.getElementById("decoracionLibreAnadir").addEventListener("click", anadirTrazoLibre);
document.getElementById("decoracionLibreLongitud").addEventListener("keydown", event => {
    if(event.key === "Enter"){
        event.preventDefault();
        anadirTrazoLibre();
    }
});
dialogoDecoracion.addEventListener("keydown", event => {
    if(document.getElementById("decoracionForma").value !== "libre")
        return;
    const direcciones = { ArrowRight: "R", ArrowUp: "U", ArrowLeft: "L", ArrowDown: "D" };
    if(direcciones[event.key]){
        event.preventDefault();
        const direccion = direcciones[event.key];
        const boton = document.querySelector(`[data-decoration-direction="${direccion}"]`);
        if(boton)
            boton.click();
    }
});
document.getElementById("formDecoracionPersonalizada").addEventListener("submit", event => {
    event.preventDefault();
    const nombre = document.getElementById("decoracionNombre").value.trim();
    const ancho = Number(document.getElementById("decoracionAncho").value);
    const alto = Number(document.getElementById("decoracionLargo").value);
    const forma = document.getElementById("decoracionForma").value;
    const color = document.getElementById("decoracionColor").value;
    if(!nombre || !Number.isFinite(ancho) || !Number.isFinite(alto) ||
        ancho <= 0 || alto <= 0)
        return;
    plantillasDecoracionPersonalizadas.push({
        nombre,
        ancho: forma === "libre"
            ? 1
            : ancho,
        alto: forma === "libre"
            ? 1
            : alto,
        forma,
        color,
        puntos: forma === "libre"
            ? decoracionLibrePuntos.map(punto => ({ ...punto }))
            : null
    });
    let puntosLibre = null;
    let anchoLibre = ancho;
    let altoLibre = alto;
    if(forma === "libre"){
        if(decoracionLibrePuntos.length < 3)
            return;
        const xs = decoracionLibrePuntos.map(punto => punto.x);
        const ys = decoracionLibrePuntos.map(punto => punto.y);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        const anchoPx = Math.max(maxX - minX, 1);
        const altoPx = Math.max(maxY - minY, 1);
        puntosLibre = decoracionLibrePuntos.map(punto => ({
            x: (punto.x - minX) / anchoPx,
            y: (punto.y - minY) / altoPx
        }));
        anchoLibre = anchoPx / 30;
        altoLibre = altoPx / 30;
    }
    plantillasDecoracionPersonalizadas[
        plantillasDecoracionPersonalizadas.length - 1
    ].puntos = puntosLibre;
    if(forma === "libre"){
        const plantilla = plantillasDecoracionPersonalizadas[
            plantillasDecoracionPersonalizadas.length - 1
        ];
        plantilla.ancho = anchoLibre;
        plantilla.alto = altoLibre;
    }
    guardarPlantillasDecoracion();
    renderizarPlantillasDecoracion();
    crearElementoDecoracion(
        nombre,
        anchoLibre,
        altoLibre,
        forma,
        color,
        puntosLibre
    );
    event.currentTarget.reset();
    decoracionLibrePuntos = [];
    document.getElementById("decoracionLibreEditor").hidden = true;
    document.querySelector(".decoration-fields").hidden = false;
    dialogoDecoracion.close();
});
document.getElementById("listaElementosDecoracion").addEventListener("input", event => {
    const idTexto = event.target.dataset.decorationId ||
        event.target.dataset.decorationColorPicker;
    if(!idTexto)
        return;
    const id = Number(idTexto);
    const swatch = document.querySelector(`[data-decoration-swatch="${id}"]`);
    if(event.target.dataset.decorationField === "color"){
        if(/^#[0-9a-f]{6}$/i.test(event.target.value.trim())){
            const color = event.target.value.trim().toUpperCase();
            const picker = document.querySelector(`[data-decoration-color-picker="${id}"]`);
            if(picker)
                picker.value = color;
            if(swatch)
                swatch.style.setProperty("--decoration-color", color);
        }
        return;
    }
    if(event.target.matches("[data-decoration-color-picker]")){
        const campo = document.querySelector(
            `[data-decoration-id="${id}"][data-decoration-field="color"]`
        );
        if(campo)
            campo.value = event.target.value.toUpperCase();
        if(swatch)
            swatch.style.setProperty("--decoration-color", event.target.value.toUpperCase());
    }
});
document.getElementById("listaElementosDecoracion").addEventListener("click", event => {
    const guardar = event.target.closest("[data-save-decoration]");
    if(guardar){
        const id = Number(guardar.dataset.saveDecoration);
        const elemento = elementosDecoracion.find(item => item.id === id);
        if(!elemento)
            return;
        const campos = document.querySelectorAll(
            `[data-decoration-id="${id}"][data-decoration-field]`
        );
        campos.forEach(campo => {
            elemento[campo.dataset.decorationField] = campo.value.trim();
        });
        if(/^#[0-9a-f]{6}$/i.test(elemento.color))
            elemento.color = elemento.color.toUpperCase();
        else
            elemento.color = "#2563eb";
        guardarEstado();
        actualizarListaDecoracion();
        dibujar();
        return;
    }
    const rotar = event.target.closest("[data-rotate-decoration]");
    if(rotar){
        const id = Number(rotar.dataset.rotateDecoration);
        const elemento = elementosDecoracion.find(item => item.id === id);
        if(!elemento)
            return;
        guardarEstado();
        elemento.rotacion = ((Number(elemento.rotacion) || 0) +
            Number(rotar.dataset.rotation)) % 360;
        decoracionSeleccionada = id;
        actualizarListaDecoracion();
        dibujar();
        return;
    }
    const boton = event.target.closest("[data-remove-decoration]");
    if(!boton)
        return;
    guardarEstado();
    const id = Number(boton.dataset.removeDecoration);
    elementosDecoracion = elementosDecoracion.filter(elemento => elemento.id !== id);
    actualizarListaDecoracion();
    dibujar();
});
document.querySelector(".section-visibility").addEventListener("change", event => {
    if(event.target.matches("[data-plan-layer]")){
        if(event.target.dataset.planLayer === "vertices"){
            mostrarVertices = event.target.checked;
        }
        dibujar();
    }
});

const dialogoSugerencias = document.getElementById("dialogoSugerencias");
const formularioSugerencias = document.getElementById("formularioSugerencias");
const camposSugerencias = document.getElementById("camposSugerencias");
const estadoSugerencias = document.getElementById("estadoSugerencias");
const enviarSugerencias = document.getElementById("enviarSugerencias");

document.getElementById("abrirSugerencias").addEventListener("click", () => {
    dialogoSugerencias.showModal();
    document.getElementById("mensajeSugerencia").focus();
});
document.getElementById("cerrarSugerencias").addEventListener("click", () => {
    dialogoSugerencias.close();
});
dialogoSugerencias.addEventListener("keydown", event => {
    if(event.key === "Escape"){
        event.preventDefault();
        event.stopPropagation();
        dialogoSugerencias.close();
    }
});
formularioSugerencias.addEventListener("input", () => {
    estadoSugerencias.textContent = "";
    delete estadoSugerencias.dataset.error;
});
formularioSugerencias.addEventListener("submit", async event => {
    event.preventDefault();
    if(enviarSugerencias.disabled)
        return;

    const mensaje = document.getElementById("mensajeSugerencia").value.trim();
    if(!mensaje){
        estadoSugerencias.dataset.error = "true";
        estadoSugerencias.textContent = "Escribe un mensaje antes de enviarlo.";
        document.getElementById("mensajeSugerencia").focus();
        return;
    }

    const datos = new FormData(formularioSugerencias);
    const incluirPlano = document.getElementById("incluirPlanoSugerencias").checked;
    datos.set("message", incluirPlano
        ? `${mensaje}\n\nPlano actual (JSON):\n${JSON.stringify(crearDatosExportacion(), null, 2)}`
        : mensaje);
    if(!datos.get("email").trim())
        datos.delete("email");
    const controlador = new AbortController();
    const tiempoLimite = setTimeout(() => controlador.abort(), 20000);
    document.getElementById("cerrarSugerencias").focus();
    camposSugerencias.disabled = true;
    enviarSugerencias.disabled = true;
    delete estadoSugerencias.dataset.error;
    estadoSugerencias.textContent = "Enviando mensaje…";

    let respuesta;
    try {
        respuesta = await fetch(formularioSugerencias.action, {
            method: "POST",
            body: datos,
            headers: { Accept: "application/json" },
            credentials: "omit",
            signal: controlador.signal
        });
    } catch(error) {
        estadoSugerencias.dataset.error = "true";
        estadoSugerencias.textContent =
            "No se ha podido confirmar el envío. Comprueba tu conexión antes de intentarlo de nuevo.";
        return;
    } finally {
        clearTimeout(tiempoLimite);
        camposSugerencias.disabled = false;
        enviarSugerencias.disabled = false;
    }

    if(!respuesta.ok){
        estadoSugerencias.dataset.error = "true";
        estadoSugerencias.textContent = respuesta.status === 429
            ? "Se ha alcanzado el límite de envíos. Inténtalo más tarde."
            : `No se ha podido enviar el mensaje (error ${respuesta.status}). Inténtalo más tarde.`;
        return;
    }

    formularioSugerencias.reset();
    estadoSugerencias.dataset.error = "false";
    estadoSugerencias.textContent = "Mensaje enviado. ¡Gracias por ayudarnos a mejorar!";
});

window.addEventListener("keydown", event => {
    if(event.key !== "Delete" && event.key !== "Del")
        return;
    if(!Number.isInteger(decoracionSeleccionada))
        return;
    if(dialogoDecoracion && dialogoDecoracion.open)
        return;
    event.preventDefault();
    guardarEstado();
    elementosDecoracion = elementosDecoracion.filter(elemento =>
        elemento.id !== decoracionSeleccionada
    );
    decoracionSeleccionada = null;
    actualizarListaDecoracion();
    dibujar();
});

window.addEventListener("keydown", e => {

    if(dialogoSugerencias.open)
        return;
    if(seccionTrabajo !== "dibujar" && !zonaTechoEnEdicion)
        return;
    if(
        document.activeElement !== document.body &&
        document.activeElement.id !== "longitud"
    ){
        return;
    }

    if(e.ctrlKey || e.metaKey || e.altKey)
        return;

    const teclas = [
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight"
    ];

    if(!teclas.includes(e.key))
        return;

    e.preventDefault();

    let dir;

    switch(e.key){

        case "ArrowUp":
            dir = "U";
            break;

        case "ArrowDown":
            dir = "D";
            break;

        case "ArrowLeft":
            dir = "L";
            break;

        case "ArrowRight":
            dir = "R";
            break;
    }

    seleccionarDireccion(dir);

});

window.addEventListener("keydown", e => {

    if(dialogoSugerencias.open)
        return;
    if(e.key === "Escape" && zonaTechoEnEdicion){
        e.preventDefault();
        cancelarZonaTecho();
        return;
    }

    if(
        e.key === "Enter" &&
        (seccionTrabajo === "dibujar" || zonaTechoEnEdicion) &&
        !e.repeat &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        (
            document.activeElement.id === "longitud" ||
            document.activeElement === document.body
        )
    ){
        e.preventDefault();
        agregarSegmento();
    }

});
	
window.addEventListener(
    "keydown",
    e => {

        if(dialogoSugerencias.open)
            return;
        if(
            (e.ctrlKey || e.metaKey) &&
            e.key.toLowerCase() === "z"
        ){

            e.preventDefault();

            deshacer();

        }

        if(
            (e.ctrlKey || e.metaKey) &&
            e.key.toLowerCase() === "y"
        ){

            e.preventDefault();
            rehacerAccion();

        }

    }
);

const tutorialSlides = [
    { workspace: "dibujar", tema: "Introducción", titulo: "El plano interior", descripcion: "Esta aplicación permite dibujar muros, organizar recintos, estimar superficies y distribuir elementos.", selector: ".page-header" },
    { workspace: "dibujar", tema: "Navegación", titulo: "Pestañas de trabajo", descripcion: "Cambia entre dibujo, recintos e instalaciones, pintura, decoración y plano completo.", selector: ".workspace-nav" },
    { workspace: "dibujar", tema: "Acciones", titulo: "Deshacer, rehacer y guardar", descripcion: "Desde esta barra puedes deshacer o rehacer cambios y exportar el plano.", selector: ".toolbar" },
    { workspace: "dibujar", tema: "Dibujo", titulo: "Añadir nuevos tramos", descripcion: "Elige dirección, introduce la longitud en metros y pulsa Añadir tramo o Enter.", selector: ".section-draw" },
    { workspace: "dibujar", tema: "Recintos", titulo: "Conectar vértices", descripcion: "Activa la conexión para cerrar recorridos y formar recintos.", selector: "#btnCerrarRecinto" },
    { workspace: "dibujar", tema: "Dimensiones", titulo: "Modificar muros", descripcion: "Selecciona un tramo y cambia su longitud desde este apartado.", selector: "#detalleDimensiones", openSelector: "#detalleDimensiones" },
    { workspace: "recintos", tema: "Recintos", titulo: "Habitaciones y alturas", descripcion: "Consulta superficies, añade alturas y organiza cada recinto.", selector: '[data-section="rooms"]', openSelector: '[data-section="rooms"]' },
    { workspace: "recintos", tema: "Aberturas", titulo: "Puertas y ventanas", descripcion: "Selecciona un muro y haz doble clic para abrir su configuración.", selector: "#detalleAberturas", openSelector: "#detalleAberturas" },
    { workspace: "recintos", tema: "Instalaciones", titulo: "Elementos de instalación", descripcion: "Añade radiadores, agua, desagües, enchufes e interruptores a un tramo.", selector: "#detalleInstalaciones", openSelector: "#detalleInstalaciones" },
    { workspace: "dibujar", tema: "Archivos", titulo: "Importar y exportar", descripcion: "Guarda una copia JSON o carga un plano previamente exportado.", selector: ".section-import", openSelector: ".section-import" },
    { workspace: "dibujar", tema: "Plano", titulo: "Dibujo y zoom", descripcion: "Selecciona elementos, arrastra el plano y utiliza los controles de zoom y ajuste.", selector: "#plano" },
    { workspace: "dibujar", tema: "Vista", titulo: "Elementos visibles", descripcion: "Activa o desactiva cotas, instalaciones, paredes, aberturas, recintos, techos y vértices.", selector: ".section-visibility", openSelector: ".section-visibility" },
    { workspace: "pintura", tema: "Pintura", titulo: "Seleccionar superficies", descripcion: "Esta pestaña permite seleccionar techos y paredes para la estimación.", selector: ".room-paint-group", openSelector: '[data-section="rooms"]' },
    { workspace: "pintura", tema: "Paredes", titulo: "Datos de la pared", descripcion: "Despliega una pared para guardar color, tienda, fecha y notas de pintado.", selector: ".wall-paint-card:first-of-type", openSelector: ".room-paint-group" },
    { workspace: "pintura", tema: "Techo", titulo: "Datos del techo", descripcion: "El techo dispone de los mismos datos de pintura que las paredes.", selector: ".ceiling-paint-card", openSelector: ".room-paint-group", abrirNotasTecho: true },
    { workspace: "decoracion", tema: "Decoración", titulo: "Elementos de distribución", descripcion: "Añade muebles y electrodomésticos con medidas reales sobre el plano.", selector: ".section-decoration", openSelector: ".section-decoration" },
    { workspace: "decoracion", tema: "Decoración", titulo: "Elementos presentes", descripcion: "Selecciona, rota, mueve o elimina elementos decorativos del plano.", selector: ".section-decoration-list", openSelector: ".section-decoration-list" },
    { workspace: "decoracion", tema: "Ayuda", titulo: "Personalización y soporte", descripcion: "Crea elementos personalizados y usa Mandarme correo para enviar sugerencias o incidencias.", selector: "#abrirSugerencias" },
    { workspace: "plano", tema: "Vista completa", titulo: "Plano completo", descripcion: "Oculta el panel lateral y amplía el plano al espacio disponible.", selector: "#plano" }
];

let tutorialIndice = 0;
let tutorialAnteriorFoco = null;

function iniciarTutorial(){
    tutorialIndice = 0;
    tutorialAnteriorFoco = document.activeElement;
    const overlay = document.getElementById("tutorialOverlay");
    overlay.hidden = false;
    overlay.setAttribute("aria-hidden", "false");
    mostrarPasoTutorial();
}

function terminarTutorial(){
    const overlay = document.getElementById("tutorialOverlay");
    document.querySelectorAll(".tutorial-highlight").forEach(elemento =>
        elemento.classList.remove("tutorial-highlight")
    );
    document.getElementById("tutorialSpotlight").style.width = "0";
    document.getElementById("tutorialSpotlight").style.height = "0";
    overlay.hidden = true;
    overlay.setAttribute("aria-hidden", "true");
    if(tutorialAnteriorFoco && typeof tutorialAnteriorFoco.focus === "function")
        tutorialAnteriorFoco.focus();
}

function mostrarPasoTutorial(){
    const slide = tutorialSlides[tutorialIndice];
    if(!slide)
        return;
    if(seccionTrabajo !== slide.workspace)
        seleccionarSeccionTrabajo(slide.workspace);
    if(slide.openSelector){
        const desplegable = document.querySelector(slide.openSelector);
        if(desplegable && "open" in desplegable)
            desplegable.open = true;
    }
    if(slide.titulo === "Datos de la pared"){
        const primeraPared = document.querySelector(".wall-paint-card");
        if(primeraPared){
            const nota = primeraPared.querySelector(".wall-paint-notes");
            if(nota)
                nota.open = true;
        }
    }
    if(slide.abrirNotasTecho){
        const notas = document.querySelector(".ceiling-paint-card .wall-paint-notes");
        if(notas)
            notas.open = true;
    }
    document.getElementById("tutorialContador").textContent =
        `${tutorialIndice + 1}/${tutorialSlides.length}`;
    document.getElementById("tutorialTema").textContent = slide.tema;
    document.getElementById("tutorialTitulo").textContent = slide.titulo;
    document.getElementById("tutorialDescripcion").textContent = slide.descripcion;
    document.getElementById("tutorialAnterior").disabled = tutorialIndice === 0;
    document.getElementById("tutorialSiguiente").textContent =
        tutorialIndice === tutorialSlides.length - 1 ? "Finalizar" : "Siguiente";
    setTimeout(() => {
        document.querySelectorAll(".tutorial-highlight").forEach(elemento =>
            elemento.classList.remove("tutorial-highlight")
        );
        const objetivo = document.querySelector(slide.selector);
        if(!objetivo)
            return;
        objetivo.classList.add("tutorial-highlight");
        objetivo.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
        setTimeout(() => {
            const rect = objetivo.getBoundingClientRect();
            const padding = 8;
            const spotlight = document.getElementById("tutorialSpotlight");
            spotlight.style.left = `${Math.max(8, rect.left - padding)}px`;
            spotlight.style.top = `${Math.max(8, rect.top - padding)}px`;
            spotlight.style.width = `${Math.max(32, rect.width + padding * 2)}px`;
            spotlight.style.height = `${Math.max(32, rect.height + padding * 2)}px`;
            posicionarTarjetaTutorial(rect);
        }, 180);
    }, 80);
}

function posicionarTarjetaTutorial(rectObjetivo){
    const card = document.querySelector(".tutorial-card");
    if(!card)
        return;
    const margen = 16;
    const anchoCard = Math.min(390, window.innerWidth - 32);
    const altoCard = card.getBoundingClientRect().height || 220;
    let left = rectObjetivo.left > window.innerWidth / 2
        ? rectObjetivo.left - anchoCard - margen
        : rectObjetivo.right + margen;
    if(left < margen)
        left = margen;
    if(left + anchoCard > window.innerWidth - margen)
        left = window.innerWidth - anchoCard - margen;
    let top = rectObjetivo.top;
    if(top + altoCard > window.innerHeight - margen)
        top = window.innerHeight - altoCard - margen;
    if(top < margen)
        top = margen;
    card.style.left = `${left}px`;
    card.style.right = "auto";
    card.style.top = `${top}px`;
    card.style.bottom = "auto";
}

function siguientePasoTutorial(){
    if(tutorialIndice >= tutorialSlides.length - 1){
        terminarTutorial();
        return;
    }
    tutorialIndice++;
    mostrarPasoTutorial();
}

function anteriorPasoTutorial(){
    if(tutorialIndice <= 0)
        return;
    tutorialIndice--;
    mostrarPasoTutorial();
}

document.getElementById("abrirTutorial").addEventListener("click", iniciarTutorial);
document.getElementById("terminarTutorial").addEventListener("click", terminarTutorial);
document.getElementById("tutorialAnterior").addEventListener("click", anteriorPasoTutorial);
document.getElementById("tutorialSiguiente").addEventListener("click", siguientePasoTutorial);
window.addEventListener("keydown", event => {
    if(event.key === "Escape" && !document.getElementById("tutorialOverlay").hidden)
        terminarTutorial();
});
window.addEventListener("resize", () => {
    if(!document.getElementById("tutorialOverlay").hidden)
        mostrarPasoTutorial();
});

actualizar();