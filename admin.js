import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";

import {

    getFirestore, collection, addDoc, query, orderBy, onSnapshot,

    deleteDoc, doc, getDocs, limit, getDoc, writeBatch, where, setDoc

} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

import { getAuth, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";



// 1. CONFIGURACIÓN FIREBASE
const firebaseConfig = {
  apiKey: "AIzaSyB38Wbf0Q9YLz61vxQXVw1oSpMNyPVGy-c",
  authDomain: "programacion-cttc.firebaseapp.com",
  projectId: "programacion-cttc",
  storageBucket: "programacion-cttc.firebasestorage.app",
  messagingSenderId: "2776502914",
  appId: "1:2776502914:web:6389898d92d7c4b5ba1a9b"
};



const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);
const teachersColRef = collection(db, "docentes");
const colRef = collection(db, "programaciones");
const dashboardGoalsColRef = collection(db, "dashboardMetas");



let selectedDocId = null;
let modulosTemporales = [];
window.editandoProgramaActivo = null;

let allTeachers = []; // Array of {id, nombre, dni}
let teacherNameDniMap = {}; // Map of { "NOMBRE": "DNI" }
let teacherNames = []; // Array of ["NOMBRE1", "NOMBRE2"]


const CAMPOS_SUMATORIA = ["Part_Programa", "Part_Curso", "Part_Beca", "Part_Pago_Programa", "Part_Pago_Curso"];
const CAMPOS_PARTICIPANTES_A_CERO = [...CAMPOS_SUMATORIA, "#Participantes Real Total"];

const FERIADOS_2026 = ["2026-01-01", "2026-04-02", "2026-04-03", "2026-05-01", "2026-06-07", "2026-06-29", "2026-07-23", "2026-07-28", "2026-07-29", "2026-08-06", "2026-08-30", "2026-10-08", "2026-11-01", "2026-12-08", "2026-12-09", "2026-12-25"];

const CAMPOS_CABECERA = ["Item", "EMPRESA", "Docente", "AÑO", "PROGRAMA", "EDICIÓN", "MODALIDAD PROGRAMA"];

const CAMPOS_GESTION = ["Modulo Orden","MODULO-CURSO", "MODALIDAD MÓDULO", "MAT-CUR", "NRC Semilla", "NRC", "Horario", "Duracion", "Fecha de inicio", "Fecha de fin", "Precio Sinfo", "Precio Sinfo - 20% Desc.", "Precio Sinfo - 25% Desc.", "#Participantes Objetivo", "#Participantes Real Total", "Part_Programa", "Part_Curso", "Part_Beca", "Part_Pago_Programa", "Part_Pago_Curso","#Participantes aprobados", "# participantes desertaron", "Software-Aplicativo", "OBS"];

const CAMPOS_CHECKBOX = ["curso virtualizado", "Con nota en SINFO?", "Con certificados emitidos?", "Con atributo?_SSADETL", "Con acta de notas_SFASLST", "Con VAEE (SENATI VIRTUAL)"];

const PROGRAMAS_NOMBRES = ["CURSO", "PROGRAMA DE GESTIÓN PARA LA FORMACIÓN DE PATRONISTAS DIGITALES", "ASISTENTE EN DISEÑO DE MODAS", "PROGRAMA DE GESTIÓN PARA FORMACIÓN DE AUDITORES DE CALIDAD TEXTIL Y CONFECCIÓN", "PROGRAMA DE ESPECIALIZACIÓN EN PATRONAJE DIGITAL Y ANIMACIÓN 3D", "TRAZABILIDAD Y GESTIÓN DE MERMAS EN LA INDUSTRIA TEXTIL", "GESTIÓN DE ALMACENES E INVENTARIOS PARA EMPRESAS EXPORTADORAS E IMPORTADORAS"];

const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];





// 2. INICIO Y SEGURIDAD
onAuthStateChanged(auth, (user) => {
    if (!user) {
        window.location.href = "login.html";
    } else {
        document.getElementById('adminUser').textContent = user.email;
        initializeAdminPanel(); // New orchestrator function
    }
});

async function initializeAdminPanel() {
    listenForTeacherUpdates(); // Configura el listener de docentes
    listenForDashboardGoals();
    loadAdminTable(); // Carga la tabla principal de cursos/programas
    initForm(); // Inicializa el formulario principal (ahora puede usar la lista de docentes)
    setupTeacherManagementEvents(); // Configura eventos para la nueva sección de docentes
}

// --- NUEVAS FUNCIONES PARA GESTIÓN DE DOCENTES ---

function listenForTeacherUpdates() {
    onSnapshot(query(teachersColRef, orderBy("nombre", "asc")), (snapshot) => {
        allTeachers = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        
        // Reset and repopulate helper structures
        teacherNameDniMap = {};
        teacherNames = [];
        allTeachers.forEach(teacher => {
            teacherNameDniMap[teacher.nombre.toUpperCase()] = teacher.dni;
            teacherNames.push(teacher.nombre);
        });

        renderTeachersTable();
        updateAllTeacherDropdowns();
    });
}

function renderTeachersTable() {
    const tbody = document.getElementById('teachersTableBody');
    if (!tbody) return;
    tbody.innerHTML = allTeachers.map(teacher => `
        <tr>
            <td>
                <input type="text" id="name-input-${teacher.id}" value="${teacher.nombre || ''}" placeholder="Editar Nombre..." class="search-input" style="width: 100%; padding: 8px; font-size: 0.85rem;">
            </td>
            <td>
                <input type="text" id="dni-input-${teacher.id}" value="${teacher.dni || ''}" placeholder="Añadir/Editar DNI..." class="search-input" style="width: 100%; padding: 8px; font-size: 0.85rem;">
            </td>
            <td style="text-align: center;">
                <button class="action-button" onclick="updateTeacher('${teacher.id}')" title="Actualizar Docente" style="background:#10b981; color:white; font-size: 0.8rem; padding: 6px 10px;">💾 Actualizar</button>
                <button class="action-button delete" onclick="deleteTeacher('${teacher.id}')" title="Eliminar Docente">🗑️</button>
            </td>
        </tr>
    `).join('');
}

async function saveTeacher() {
    const nameInput = document.getElementById('newTeacherName');
    const dniInput = document.getElementById('newTeacherDni');
    const nombre = nameInput.value.trim().toUpperCase();
    const dni = dniInput.value.trim();

    if (!nombre) {
        alert("Por favor, complete al menos el nombre del docente.");
        return;
    }

    const nameExists = allTeachers.some(t => t.nombre && t.nombre.toUpperCase() === nombre);
    if (nameExists) {
        alert("Ya existe un docente con ese nombre.");
        return;
    }

    // El DNI debe ser único solo si se proporciona.
    if (dni && allTeachers.some(t => t.dni && t.dni === dni)) {
        alert("Ya existe un docente con ese DNI.");
        return;
    }

    try {
        await addDoc(teachersColRef, { nombre, dni });
        alert("✅ Docente guardado con éxito.");
        nameInput.value = '';
        dniInput.value = '';
    } catch (error) {
        console.error("Error guardando docente:", error);
        alert("❌ Hubo un error al guardar el docente.");
    }
}

window.deleteTeacher = async (id) => {
    if (confirm("¿Está seguro de que desea eliminar a este docente? Esta acción no se puede deshacer.")) {
        try {
            await deleteDoc(doc(db, "docentes", id));
            alert("🗑️ Docente eliminado.");
        } catch (error) {
            console.error("Error eliminando docente:", error);
            alert("❌ Hubo un error al eliminar el docente.");
        }
    }
};

window.updateTeacher = async (id) => {
    const nameInput = document.getElementById(`name-input-${id}`);
    const dniInput = document.getElementById(`dni-input-${id}`);
    if (!nameInput || !dniInput) return;

    const newName = nameInput.value.trim().toUpperCase();
    const newDni = dniInput.value.trim();

    if (!newName) {
        alert("El nombre del docente no puede estar vacío.");
        return;
    }

    // Validar que el nombre no esté duplicado (excluyendo el docente actual)
    const nameExists = allTeachers.some(t => t.id !== id && t.nombre && t.nombre.toUpperCase() === newName);
    if (nameExists) {
        alert("Ya existe otro docente con ese nombre.");
        return;
    }

    // Validar que el DNI no esté duplicado (si se proporciona y excluyendo el docente actual)
    if (newDni && allTeachers.some(t => t.id !== id && t.dni && t.dni === newDni)) {
        alert("Ya existe otro docente con ese DNI.");
        return;
    }

    try {
        const teacherDocRef = doc(db, "docentes", id);
        await setDoc(teacherDocRef, { nombre: newName, dni: newDni }, { merge: true });
        alert("✅ Docente actualizado con éxito.");
    } catch (error) {
        console.error("Error actualizando docente:", error);
        alert("❌ Hubo un error al actualizar el docente.");
    }
};

function setupTeacherManagementEvents() {
    const btnSave = document.getElementById('btnSaveTeacher');
    if (btnSave) {
        btnSave.onclick = saveTeacher;
    }
}


// 3. GENERACIÓN DINÁMICA

async function initForm() {

    const grid = document.getElementById('fieldsGrid');

    if(!grid) return;

    let nextItem = 1;

    const qItem = query(colRef, orderBy("Item", "desc"), limit(1));

    const querySnapshot = await getDocs(qItem);

    if (!querySnapshot.empty) nextItem = (parseInt(querySnapshot.docs[0].data().Item) || 0) + 1;



    let html = CAMPOS_CABECERA.map(c => renderInput(c, nextItem)).join('');

    html += `<div class="field-group" id="group_CODIGO_PROGRAMA" style="display:none; grid-column: 1 / -1; background:#fefce8; padding:10px; border-radius:8px; border:1px solid #fef08a;">

                <label>CÓDIGO-PROGRAMA</label><input type="text" id="f_CODIGO_PROGRAMA" placeholder="ID de Programa...">

             </div>`;

    html += `<div id="camposGestion" style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 15px; grid-column: 1 / -1; margin-top:20px;">

                ${CAMPOS_GESTION.map(c => renderInput(c, nextItem)).join('')}

             </div>`;

    html += `<div class="checklist-container" style="grid-column: 1 / -1; margin-top: 20px; padding: 15px; background: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0;">

                <h3 style="font-size: 13px; color: #64748b; margin-bottom: 10px;">INDICADORES DE CONTROL (SI/NO)</h3>

                <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 10px;">

                    ${CAMPOS_CHECKBOX.map(c => `<label style="display: flex; align-items: center; gap: 8px; font-size: 12px; cursor: pointer;"><input type="checkbox" id="f_${c.replace(/ /g, "_")}"> ${c}</label>`).join('')}

                </div>

            </div>`;

    html += `<div id="seccionMultiModulos" style="display:none; grid-column: 1 / -1; margin-top: 30px; border-top: 2px solid #e2e8f0; padding-top: 20px;">

                <div style="background: #f1f5f9; padding: 20px; border-radius: 12px; text-align:right;">

                    <button type="button" id="btnSubirModulo" class="btn-save" style="background: #059669;">+ AGREGAR AL PROGRAMA</button>

                </div>

                <div id="listaModulosAgregados" style="margin-top: 20px;"></div>

             </div>`;

    grid.innerHTML = html;

    configurarEventos();

}



function renderInput(campo, nextItem) {

    const id = `f_${campo.replace(/ /g, "_")}`;

    let input = '';

    if (campo === "Item") input = `<input type="number" id="${id}" value="${nextItem}" readonly style="background:#e5e7eb;">`;

    else if (campo === "AÑO") input = `<input type="number" id="${id}" value="2026">`;



    else if (campo === "Docente") {
        input = `
            <div class="multi-docente-container">
                <select id="${id}" multiple style="height: 150px; padding: 5px; width: 100%;">
                    ${teacherNames.map(d => `<option value="${d}">${d}</option>`).join('')}
                </select>
                <small style="color: #64748b; font-size: 10px;">Mantenga presionado Ctrl (o Cmd) para seleccionar varios.</small>
            </div>`;
    }



    else if (campo === "PROGRAMA") {input = `

        <input type="text" id="${id}" list="list_programas" placeholder="Nombre del programa..." class="search-input">

        <datalist id="list_programas">

            ${PROGRAMAS_NOMBRES.map(p => `<option value="${p}">`).join('')}

        </datalist>`;

    }

    else if (campo.includes("MODALIDAD")) input = `<select id="${id}"><option value="Online">Online</option><option value="Presencial">Presencial</option><option value="Semipresencial">Semipresencial</option></select>`;

    else if (campo === "Horario") input = `<div id="horarioContainer" style="grid-column: 1 / -1;"></div><input type="hidden" id="${id}">`;

    else if (campo === "EDICIÓN") input = `<input type="number" id="${id}" value="1">`;

    else {

        let type = campo.includes("Fecha") ? "date" : campo.includes("#") || campo.includes("Precio") ? "number" : "text";

        input = `<input type="${type}" id="${id}" placeholder="${campo}...">`;

    }

    return `<div class="field-group" id="group_${campo.replace(/ /g, "_")}"><label>${campo}</label>${input}</div>`;

}



// 4. LÓGICA DE TIEMPOS (SIN LAGEO)

function updateHorarioUI(modalidad) {

    const container = document.getElementById('horarioContainer');

    if (!container) return;

    let b1 = modalidad === "Semipresencial" ? "ONLINE" : modalidad.toUpperCase();

    let b2 = modalidad === "Semipresencial" ? "PRESENCIAL" : modalidad.toUpperCase();

    container.innerHTML = `<div style="display: flex; flex-direction: column; gap: 10px; margin-top: 10px;">${renderBloque(b1, "f0fdf4", "22c55e")}${renderBloque(b2, "f0f9ff", "0ea5e9")}</div>`;

}



function renderBloque(tipo, bgColor, borderColor) {

    return `<div class="horario-bloque" style="padding:12px; background:#${bgColor}; border-left: 5px solid #${borderColor}; border-radius:4px; margin-bottom:10px;">

                <p style="font-weight:bold; font-size:11px; margin-bottom:8px;">BLOQUE: ${tipo}</p>

                <div style="display:flex; gap:6px; margin-bottom:10px;">

                    ${DIAS.map(d => `<button type="button" class="btn-dia" onclick="this.classList.toggle('active')">${d}</button>`).join('')}

                </div>

                <div style="font-size:12px;">De: <input type="time" class="t-ini"> A: <input type="time" class="t-fin"></div>

            </div>`;

}



function calcularFechaFin() {

    const inicio = document.getElementById('f_Fecha_de_inicio')?.value;

    const duracion = parseInt(document.getElementById('f_Duracion')?.value);

   

    // VALIDACIÓN PREVIA PARA EVITAR BUCLE INFINITO

    const diasActivos = Array.from(document.querySelectorAll('.btn-dia.active'));

    if (!inicio || isNaN(duracion) || duracion <= 0 || diasActivos.length === 0) return;



    let horasAcumuladas = 0;

    let fechaActual = new Date(inicio + "T00:00:00");

    const diasClase = {};



    document.querySelectorAll('.horario-bloque').forEach(bloque => {

        const dBloque = Array.from(bloque.querySelectorAll('.btn-dia.active')).map(b => b.textContent);

        const t1 = bloque.querySelector('.t-ini').value;

        const t2 = bloque.querySelector('.t-fin').value;

        if (dBloque.length > 0 && t1 && t2) {

            const h = (new Date(`2026-01-01T${t2}`) - new Date(`2026-01-01T${t1}`)) / 3600000;

            if (h > 0) dBloque.forEach(d => diasClase[d] = h);

        }

    });



    const mapa = { "Dom":0, "Lun":1, "Mar":2, "Mié":3, "Jue":4, "Vie":5, "Sáb":6 };

    const activos = Object.keys(diasClase).map(d => mapa[d]);

    if (activos.length === 0) return;



    let limiteSeguridad = 0;

    while (horasAcumuladas < duracion && limiteSeguridad < 2000) {

        const iso = fechaActual.toISOString().split('T')[0];

        if (activos.includes(fechaActual.getDay()) && !FERIADOS_2026.includes(iso)) {

            const nom = Object.keys(mapa).find(k => mapa[k] === fechaActual.getDay());

            horasAcumuladas += diasClase[nom];

        }

        if (horasAcumuladas < duracion) fechaActual.setDate(fechaActual.getDate() + 1);

        limiteSeguridad++;

    }

   

    const inputFin = document.getElementById('f_Fecha_de_fin');

    if (inputFin) inputFin.value = fechaActual.toISOString().split('T')[0];

}



// 5. EVENTOS

function configurarEventos() {

    const regType = document.getElementById('regType');

    if (regType) {

        regType.addEventListener('change', (e) => {

            const esProg = e.target.value === "PROGRAMA";

            document.getElementById('seccionMultiModulos').style.display = esProg ? 'block' : 'none';

            document.getElementById('group_CODIGO_PROGRAMA').style.display = (esProg || selectedDocId) ? 'block' : 'none';

        });

    }



    const modMod = document.getElementById('f_MODALIDAD_MÓDULO');

    if (modMod) {

        modMod.addEventListener('change', (e) => updateHorarioUI(e.target.value));

        updateHorarioUI(modMod.value || "Online");

    }



    document.getElementById('f_Fecha_de_inicio')?.addEventListener('change', calcularFechaFin);

    document.getElementById('f_Duracion')?.addEventListener('change', calcularFechaFin);

    document.addEventListener('click', (e) => {

        if(e.target.classList.contains('btn-dia')) setTimeout(calcularFechaFin, 100);

    });



    // --- INTERCAMBIO DE FECHAS POR NÚMERO DE MÓDULO ---

    document.getElementById('f_Modulo_Orden')?.addEventListener('change', (e) => {

        const nuevoOrden = parseInt(e.target.value);

        // Busca si el número ya existe en los módulos que estás agregando actualmente

        const existente = modulosTemporales.find(m => parseInt(m["Modulo Orden"]) === nuevoOrden);

       

        if (existente) {

            document.getElementById('f_Fecha_de_inicio').value = existente["Fecha de inicio"];

            calcularFechaFin();

            alert(`Sincronizado: Se ha tomado la fecha de inicio del Módulo ${nuevoOrden}`);

        }

    });



    // --- SUMA AUTOMÁTICA DE PARTICIPANTES ---

    const totalInput = document.getElementById('f_#Participantes_Real_Total');

    if (totalInput) totalInput.readOnly = true;



    CAMPOS_SUMATORIA.forEach(campo => {

        const input = document.getElementById(`f_${campo}`);

        input?.addEventListener('input', () => {

            let suma = 0;

            CAMPOS_SUMATORIA.forEach(c => {

                suma += parseInt(document.getElementById(`f_${c}`)?.value || 0);

            });

            if (totalInput) totalInput.value = suma;

        });

    });

    const btnSubirModulo = document.getElementById('btnSubirModulo');

    if (btnSubirModulo) {

        // Sugerir número de módulo automático al preparar la subida

        const inputOrden = document.getElementById('f_Modulo_Orden');

        if (inputOrden) inputOrden.value = modulosTemporales.length + 1;



        btnSubirModulo.onclick = (e) => {

            e.preventDefault();

            const data = recolectarDatosGestion();

            if(!data.NRC || !data["MODULO-CURSO"]) return alert("⚠️ Complete NRC y Nombre del Módulo");



            modulosTemporales.push(data);

            actualizarListaVisual();

            vaciarCamposModuloControlado(data["Fecha de fin"]);

           

            const item = document.getElementById('f_Item');

            if(item) item.value = parseInt(item.value) + 1;



            // Actualizar el sugerido para el siguiente módulo

            if (inputOrden) inputOrden.value = modulosTemporales.length + 1;

        };

    }

}



function recolectarDatosGestion() {

    const data = {};

    let horarioStr = "";

   

    // 1. Recolección de Horario (Bloques) - Solo recopilar bloques que tengan días activos

    document.querySelectorAll('.horario-bloque').forEach(b => {

        const dias = Array.from(b.querySelectorAll('.btn-dia.active')).map(btn => btn.textContent);

        const tipoBloque = b.querySelector('p').textContent; // Ej: "BLOQUE: ONLINE"

        const horaIni = b.querySelector('.t-ini').value;

        const horaFin = b.querySelector('.t-fin').value;

        

        // Solo agregar si hay días Y horas definidas

        if (dias.length > 0 && horaIni && horaFin) {

            horarioStr += `${tipoBloque}: ${dias.join('-')} (${horaIni} a ${horaFin}) | `;

        }

    });

    

    // Limpiar trailing " | " si existe

    horarioStr = horarioStr.replace(/ \| $/, '');



    // 2. Recolección de Campos de Gestión

    CAMPOS_GESTION.forEach(c => {

        const id = `f_${c.replace(/ /g, "_")}`;

        const el = document.getElementById(id);

        if (c === "Horario") data[c] = horarioStr;

        else if (el) data[c] = el.value;

    });

    // 4. Recolección de Checkboxes (SI/NO)

    CAMPOS_CHECKBOX.forEach(c => {

        const el = document.getElementById(`f_${c.replace(/ /g, "_")}`);

        if (el) data[c] = el.checked ? "SI" : "NO";

    });



    return data;

}



// 6. APOYO EDICIÓN Y LIMPIEZA

window.prepareEditPrograma = async (nombrePrograma) => {

    if(!nombrePrograma) {
        alert("Error: No se especificó el nombre del programa.");
        return;
    }

    try {

        modulosTemporales = [];

        selectedDocId = null;

        console.log(`[EDIT] Buscando programa: "${nombrePrograma}"`);

        const qCabecera = query(colRef, where("PROGRAMA", "==", nombrePrograma), limit(1));

        const snapCabecera = await getDocs(qCabecera);

        console.log(`[EDIT] Resultados cabecera: ${snapCabecera.size}`);

       

        if (!snapCabecera.empty) {

            const data = snapCabecera.docs[0].data();

            document.getElementById('regType').value = "PROGRAMA";

            document.getElementById('regType').dispatchEvent(new Event('change'));

           

            CAMPOS_CABECERA.forEach(c => {

                const el = document.getElementById(`f_${c.replace(/ /g, "_")}`);

                if (el) el.value = data[c] || "";

            });
            
            const elCod = document.getElementById('f_CODIGO_PROGRAMA');
            if (elCod) {
                elCod.value = data["CODIGO-PROGRAMA"] || data["f_CODIGO_PROGRAMA"] || "";
                document.getElementById('group_CODIGO_PROGRAMA').style.display = 'block';
            }

            const elDocente = document.getElementById('f_Docente');
            if (elDocente && elDocente.multiple) {
                const docentesGuardados = (data["Docente"] || "").split(',').map(s => s.trim());
                Array.from(elDocente.options).forEach(option => {
                    option.selected = docentesGuardados.includes(option.value);
                });
            }

            // Cargar módulos

            const qModulos = query(colRef, where("PROGRAMA", "==", nombrePrograma), where("TIPO", "==", "MÓDULO"));

            const snapModulos = await getDocs(qModulos);

            console.log(`[EDIT] Módulos encontrados: ${snapModulos.size}`);

           

            let tempArray = [];

            snapModulos.forEach(docModulo => {

                tempArray.push({ id: docModulo.id, ...docModulo.data() });

            });



            modulosTemporales = tempArray.sort((a, b) => (parseInt(a["Modulo Orden"]) || 0) - (parseInt(b["Modulo Orden"]) || 0));



            // NUEVA: Sincronizar fechas de módulos que estén vacías

            sincronizarFechasModulos();



            actualizarListaVisual();

            window.editandoProgramaActivo = nombrePrograma;

            document.getElementById('btnSubmitMain').textContent = "ACTUALIZAR PROGRAMA COMPLETO";

           

            // NUEVA: Agregar evento listener a la fecha de inicio para actualizar cascada

            const inputFechaInicio = document.getElementById('f_Fecha_de_inicio');

            if (inputFechaInicio) {

                inputFechaInicio.addEventListener('change', () => {

                    recalcularFechasModulosCascada();

                });

            }

           

            console.log(`[EDIT] ✅ Programa cargado exitosamente. Módulos temporales: ${modulosTemporales.length}`);

            // Abrir la sección de configuración si está cerrada
            const configContainer = document.getElementById('configSection');
            if (configContainer) {
                const configHeader = configContainer.querySelector('.section-header-collapsible');
                const contentSection = configHeader.nextElementSibling;
                if (contentSection && contentSection.style.display === 'none') {
                    configHeader.click(); // Simular click para abrir
                }
            }

            // Scroll hacia arriba después de que el DOM esté completamente actualizado
            setTimeout(() => {
                const formElement = document.getElementById('adminForm');
                if (formElement) {
                    formElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
                } else {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                }
            }, 100);

        } else {

            alert(`⚠️ No se encontró el programa "${nombrePrograma}". Verifica que exista.`);

            console.log(`[EDIT] Error: Programa no encontrado. Buscó: "${nombrePrograma}"`);

        }

    } catch (error) {

        console.error("Error al recuperar:", error);

        alert("Error al cargar componentes: " + error.message);

    }

};

function vaciarCamposModuloControlado(fechaFinRef) {

    const nom = document.getElementById('f_MODULO-CURSO');

    if (nom) nom.value = "";

    if (fechaFinRef) {

        let fBase = new Date(fechaFinRef + "T00:00:00");

        fBase.setDate(fBase.getDate() + 7);

        const inputIni = document.getElementById('f_Fecha_de_inicio');

        if (inputIni) { inputIni.value = fBase.toISOString().split('T')[0]; calcularFechaFin(); }

    }

    const nrc = document.getElementById('f_NRC');

    if (nrc) { nrc.value = ""; nrc.focus(); }

}



function actualizarListaVisual() {

    const container = document.getElementById('listaModulosAgregados');

    container.innerHTML = modulosTemporales.map((mod, i) => `<div style="background:#fff; padding:10px; border:1px solid #ddd; border-radius:8px; margin-bottom:5px; display:flex; justify-content:space-between;"><div><strong>${mod["MODULO-CURSO"]}</strong> (NRC: ${mod.NRC})</div><button type="button" onclick="eliminarMod(${i})" style="color:red; border:none; background:none; cursor:pointer;">🗑️</button></div>`).join('');

}

window.eliminarMod = (i) => { modulosTemporales.splice(i, 1); actualizarListaVisual(); };



// 7. GUARDADO Y EXCEL
/* ==========================================================
   OPTIMIZACIÓN INTEGRAL - ADMIN.JS
   ========================================================== */
document.getElementById('adminForm').onsubmit = async (e) => {

    e.preventDefault();

    const btnSubmit = document.getElementById('btnSubmitMain');

    const tipo = document.getElementById('regType').value;
    // 1. Bloqueo de seguridad y feedback visual
    btnSubmit.disabled = true;
    const originalText = btnSubmit.textContent;

    btnSubmit.textContent = "Procesando...";
    try {

        // --- SECCIÓN 1: LÓGICA DE REPROGRAMACIÓN EN CASCADA ---

        let diffDiasUtiles = 0;

        let programaParaCascada = null;

        let ordenActual = 0;



        if (selectedDocId && !window.editandoProgramaActivo) {

            const snapAnterior = await getDoc(doc(db, "programaciones", selectedDocId));

            if (snapAnterior.exists()) {

                const dataAnt = snapAnterior.data();

                const fechaNueva = document.getElementById('f_Fecha_de_inicio').value;

                const fechaVieja = dataAnt["Fecha de inicio"];



                if (fechaNueva !== fechaVieja && dataAnt.TIPO === "MÓDULO") {

                    const d1 = new Date(fechaVieja + "T00:00:00");

                    const d2 = new Date(fechaNueva + "T00:00:00");

                    diffDiasUtiles = Math.round((d2 - d1) / (1000 * 60 * 60 * 24));

                    programaParaCascada = dataAnt.PROGRAMA;

                    ordenActual = parseInt(dataAnt["Modulo Orden"]) || 0;

                }

            }

        }



        // --- SECCIÓN 2: RECOLECCIÓN DE DATOS DE CABECERA ---

        const nCabecera = {};
        CAMPOS_CABECERA.forEach(c => {
            const el = document.getElementById(`f_${c.replace(/ /g, "_")}`);
            if (c === 'Docente' && el && el.multiple) {
                const seleccionados = Array.from(el.selectedOptions).map(opt => opt.value);
                nCabecera["Docente"] = seleccionados.join(", ");
                const dnis = seleccionados.map(nombre => teacherNameDniMap[nombre.toUpperCase()] || '');
                nCabecera["Docente_DNI"] = dnis.join(", ");
            } else if (el) {
                nCabecera[c] = el.value;
            }
        });
        
        const elCod = document.getElementById('f_CODIGO_PROGRAMA');
        if (elCod) nCabecera["CODIGO-PROGRAMA"] = elCod.value;

        // Fundamental para gestionar el cambio de nombre en CLONES

        const nuevoNombrePrograma = document.getElementById('f_PROGRAMA').value.trim();

        const gestionData = recolectarDatosGestion();



        // --- SECCIÓN 3: EDICIÓN DE PROGRAMA COMPLETO (INCLUYE CLONES) ---

        if (window.editandoProgramaActivo) {

            if (modulosTemporales.length === 0) throw new Error("No hay módulos cargados para actualizar.");



            const batch = writeBatch(db);

           

            for (const m of modulosTemporales) {

                // Limpieza de ID para evitar error "No document to update"

                const { id: docId, ...datosM } = m;



                const dataFinal = {

                    ...nCabecera,

                    ...datosM,

                    PROGRAMA: nuevoNombrePrograma, // Propaga el nuevo nombre (sin COPIA)

                    timestamp: new Date()

                };



                if (docId) {

                    const docRef = doc(db, "programaciones", docId);

                    batch.set(docRef, dataFinal, { merge: true });

                } else {

                    const newRef = doc(collection(db, "programaciones"));

                    batch.set(newRef, { ...dataFinal, TIPO: "MÓDULO" });

                }

            }

           

            await batch.commit();

            alert(`✅ Programa "${nuevoNombrePrograma}" actualizado con éxito.`);

            window.editandoProgramaActivo = null;

            location.reload();

            return;

        }



        // --- SECCIÓN 4: NUEVA PUBLICACIÓN O EDICIÓN INDIVIDUAL ---

        if (tipo === "PROGRAMA") {

            if (modulosTemporales.length === 0) throw new Error("Agregue módulos primero.");

            const batch = writeBatch(db);

            modulosTemporales.forEach(m => {

                const { id: _, ...datosPuros } = m;

                const newRef = doc(collection(db, "programaciones"));

                batch.set(newRef, { ...nCabecera, ...datosPuros, TIPO: "MÓDULO", timestamp: new Date() });

            });

            await batch.commit();

            alert("✅ Programa publicado.");

        }

        else if (selectedDocId) {

            if (programaParaCascada && diffDiasUtiles !== 0) {

                await ejecutarCascadaProgramas(programaParaCascada, ordenActual, diffDiasUtiles);

            }

            await setDoc(doc(db, "programaciones", selectedDocId), {

                ...nCabecera, ...gestionData, timestamp: new Date()

            }, { merge: true });

            alert("✅ Registro actualizado.");

        }

        else {

            await addDoc(colRef, { ...nCabecera, ...gestionData, TIPO: "CURSO", timestamp: new Date() });

            alert("✅ Registro creado.");

        }



        location.reload();



    } catch (err) {

        console.error("Error detallado:", err);

        alert("❌ Error: " + err.message);

        btnSubmit.disabled = false;

        btnSubmit.textContent = originalText;

    }

};



// Nueva función para sincronizar fechas de módulos basándose en el primero

function sincronizarFechasModulos() {

    if (modulosTemporales.length === 0) return;

   

    // Ordenar módulos por "Modulo Orden" para procesar en el orden correcto

    const modulosOrdenados = [...modulosTemporales].sort((a, b) =>

        (parseInt(a["Modulo Orden"]) || 0) - (parseInt(b["Modulo Orden"]) || 0)

    );

   

    // Obtener horario y modalidad del módulo 1 para copiar a los demás

    const moduloPrimero = modulosOrdenados[0];

    const horarioPrimero = moduloPrimero ? moduloPrimero.Horario : null;

    const modalidadPrimera = moduloPrimero ? moduloPrimero["MODALIDAD MÓDULO"] : null;

   

    // Procesar cada módulo en orden

    modulosOrdenados.forEach((m, idx) => {

        // Copiar horario y modalidad del módulo 1 a todos los demás

        if (idx > 0) {

            if (horarioPrimero) m.Horario = horarioPrimero;

            if (modalidadPrimera) m["MODALIDAD MÓDULO"] = modalidadPrimera;

        }

        

        // Calcular fecha de fin para el módulo actual basándose en su fecha de inicio

        if (m["Fecha de inicio"] && m["Fecha de inicio"].trim() !== "") {

            m["Fecha de fin"] = calcularFechaFinModulo(m);

        }

       

        // Si no es el último módulo (por orden), calcular fecha de inicio del siguiente

        if (idx < modulosOrdenados.length - 1) {

            const modSiguiente = modulosOrdenados[idx + 1];

           

            // Si el siguiente módulo no tiene fecha de inicio, calcularla

            if (!modSiguiente["Fecha de inicio"] || modSiguiente["Fecha de inicio"].trim() === "") {

                if (m["Fecha de fin"]) {

                    // Comenzar 7 días después del fin del módulo actual

                    let fechaInicio = new Date(m["Fecha de fin"] + "T00:00:00");

                    fechaInicio.setDate(fechaInicio.getDate() + 7);

                   

                    // Solo saltar feriados, NO domingos

                    while (FERIADOS_2026.includes(fechaInicio.toISOString().split('T')[0])) {

                        fechaInicio.setDate(fechaInicio.getDate() + 1);

                    }

                   

                    modSiguiente["Fecha de inicio"] = fechaInicio.toISOString().split('T')[0];

                }

            }

        }

    });

   

    actualizarListaVisual();

}



// Nueva función para recalcular fechas en cascada cuando se edita el Módulo 1

function recalcularFechasModulosCascada() {

    if (modulosTemporales.length === 0) return;

   

    // Obtener la nueva fecha de inicio desde el formulario

    const nuevaFechaInicio = document.getElementById('f_Fecha_de_inicio')?.value;

   

    if (!nuevaFechaInicio || nuevaFechaInicio.trim() === "") return;

   

    // Ordenar módulos por "Modulo Orden" para procesar en el orden correcto

    const modulosOrdenados = [...modulosTemporales].sort((a, b) =>

        (parseInt(a["Modulo Orden"]) || 0) - (parseInt(b["Modulo Orden"]) || 0)

    );

   

    // Actualizar la fecha del primer módulo (Modulo Orden = 1)

    const modPrimero = modulosOrdenados[0];

    if (modPrimero) {

        modPrimero["Fecha de inicio"] = nuevaFechaInicio;

    }

   

    // Recalcular fechas de fin e inicio de todos los módulos en orden

    modulosOrdenados.forEach((m, idx) => {

        // Calcular fecha de fin para el módulo actual

        m["Fecha de fin"] = calcularFechaFinModulo(m);

       

        // Calcular fecha de inicio del siguiente módulo (según Modulo Orden)

        if (idx < modulosOrdenados.length - 1) {

            const modSiguiente = modulosOrdenados[idx + 1];

           

            // Comenzar 7 días después del fin del módulo actual

            let fechaInicio = new Date(m["Fecha de fin"] + "T00:00:00");

            fechaInicio.setDate(fechaInicio.getDate() + 7);

           

            // Solo saltar feriados

            while (FERIADOS_2026.includes(fechaInicio.toISOString().split('T')[0])) {

                fechaInicio.setDate(fechaInicio.getDate() + 1);

            }

           

            modSiguiente["Fecha de inicio"] = fechaInicio.toISOString().split('T')[0];

        }

    });

   

    actualizarListaVisual();

}



// Función para actualizar fechas de módulos desde la tabla editable

async function actualizarFechasModuloDesdeTabla(moduloId, nuevaFechaInicio, nombrePrograma) {
    try {
        // 1. Obtener el snapshot actual del módulo para tener la duración y horario
        const docRef = doc(db, "programaciones", moduloId);
        const snap = await getDoc(docRef);
        
        if (!snap.exists()) return;
        const data = snap.data();
        
        // 2. Actualizar la fecha de inicio en el objeto local para el cálculo
        data["Fecha de inicio"] = nuevaFechaInicio;
        
        // 3. RECALCULAR la fecha de fin con la lógica existente
        const nuevaFechaFin = calcularFechaFinModulo(data);

        // 4. Guardar AMBAS fechas en Firebase
        await setDoc(docRef, {
            "Fecha de inicio": nuevaFechaInicio,
            "Fecha de fin": nuevaFechaFin
        }, { merge: true });
        
        // 5. Actualizar la UI (el input de fecha fin en la tabla)
        const inputFin = document.querySelector(`input[data-modulo-id="${moduloId}"].fecha-modulo-fin`);
        if (inputFin) inputFin.value = nuevaFechaFin;

        // Lógica de cascada si aplica...
        if (window.editandoProgramaActivo === nombrePrograma) {
            // ... (tu lógica de modulosTemporales)
        }
    } catch (err) {
        console.error("Error:", err);
    }
}



// Función para recalcular fechas cuando se edita desde la tabla

async function recalcularFechasModulosCascadaDesdeTabla(nombrePrograma) {

    if (modulosTemporales.length === 0) return;

   

    // Ordenar módulos por "Modulo Orden"

    const modulosOrdenados = [...modulosTemporales].sort((a, b) =>

        (parseInt(a["Modulo Orden"]) || 0) - (parseInt(b["Modulo Orden"]) || 0)

    );

   

    // Recalcular fechas de fin e inicio de todos los módulos en orden

    for (const m of modulosOrdenados) {

        if (!m["Fecha de inicio"] || m["Fecha de inicio"].trim() === "") continue;

       

        // Calcular fecha de fin para el módulo actual

        m["Fecha de fin"] = calcularFechaFinModulo(m);

       

        // Actualizar en Firebase

        await setDoc(doc(db, "programaciones", m.id), {

            "Fecha de fin": m["Fecha de fin"]

        }, { merge: true });

       

        // Encontrar el índice del módulo siguiente

        const idx = modulosOrdenados.indexOf(m);

        if (idx !== -1 && idx < modulosOrdenados.length - 1) {

            const modSiguiente = modulosOrdenados[idx + 1];

           

            // Comenzar 7 días después del fin del módulo actual

            let fechaInicio = new Date(m["Fecha de fin"] + "T00:00:00");

            fechaInicio.setDate(fechaInicio.getDate() + 7);

           

            // Solo saltar feriados

            while (FERIADOS_2026.includes(fechaInicio.toISOString().split('T')[0])) {

                fechaInicio.setDate(fechaInicio.getDate() + 1);

            }

           

            modSiguiente["Fecha de inicio"] = fechaInicio.toISOString().split('T')[0];

           

            // Actualizar en Firebase

            await setDoc(doc(db, "programaciones", modSiguiente.id), {

                "Fecha de inicio": modSiguiente["Fecha de inicio"]

            }, { merge: true });

        }

    }

}



// Nueva función para actualizar horario y modalidad en cascada desde un módulo

window.actualizarHorarioCascada = async (moduloId, nombrePrograma) => {

    if (!confirm(`¿Actualizar horario, frecuencia (días) y modalidad en cascada desde este módulo?\n\nEsto copiará el horario completo (días, horas) y modalidad de este módulo a todos los siguientes.`)) return;

    try {

        // Obtener el módulo actual

        const snap = await getDoc(doc(db, "programaciones", moduloId));

        if (!snap.exists()) {

            alert("Error: No se encontró el módulo.");

            return;

        }

        const moduloActual = snap.data();

        const ordenActual = parseInt(moduloActual["Modulo Orden"]) || 0;

        const horarioActual = moduloActual.Horario; // Contiene bloques con días, horas y modalidad

        const modalidadActual = moduloActual["MODALIDAD MÓDULO"];

        

        if (!horarioActual || !modalidadActual) {

            alert("⚠️ El módulo debe tener horario (con días y horas) y modalidad definidos.");

            return;

        }

        

        console.log(`[HORARIO] Copiando horario y frecuencia desde módulo ${ordenActual}:`, horarioActual);

        

        // Obtener todos los módulos del programa

        const q = query(colRef, where("PROGRAMA", "==", nombrePrograma), where("TIPO", "==", "MÓDULO"));

        const snapModulos = await getDocs(q);

        const modulos = [];

        snapModulos.forEach(doc => {

            modulos.push({ id: doc.id, ...doc.data() });

        });

        

        // Ordenar por "Modulo Orden"

        const modulosOrdenados = modulos.sort((a, b) =>

            (parseInt(a["Modulo Orden"]) || 0) - (parseInt(b["Modulo Orden"]) || 0)

        );

        

        // Actualizar horario, días (frecuencia) y modalidad de módulos desde el actual en adelante

        const batch = writeBatch(db);

        

        for (let i = 0; i < modulosOrdenados.length; i++) {

            const mod = modulosOrdenados[i];

            const orden = parseInt(mod["Modulo Orden"]) || 0;

            

            // Solo procesar módulos desde el actual hacia adelante

            if (orden < ordenActual) continue;

            

            // Actualizar módulo con el horario completo (con días/frecuencia) y modalidad

            batch.set(doc(db, "programaciones", mod.id), {

                "Horario": horarioActual,

                "MODALIDAD MÓDULO": modalidadActual,

                timestamp: new Date()

            }, { merge: true });

            

            console.log(`[HORARIO] Actualizando módulo ${orden}: ${mod["MODULO-CURSO"]}`);

        }

        

        await batch.commit();

        alert("✅ Horario, frecuencia (días) y modalidad actualizados en cascada correctamente.");

        loadAdminTable();

    } catch (err) {

        console.error("Error al actualizar horario:", err);

        alert("❌ Error: " + err.message);

    }

};

async function obtenerModuloYModulosSiguientes(moduloId) {
    const moduloSnapshot = await getDoc(doc(db, 'programaciones', moduloId));
    if (!moduloSnapshot.exists()) throw new Error('No se encontró el módulo seleccionado.');

    const moduloOrigen = moduloSnapshot.data();
    const programa = moduloOrigen.PROGRAMA;
    const ordenOrigen = parseInt(moduloOrigen['Modulo Orden'], 10);
    if (moduloOrigen.TIPO !== 'MÓDULO' || !programa || !Number.isFinite(ordenOrigen)) {
        throw new Error('El registro seleccionado no es un módulo válido de un programa.');
    }

    const modulosSnapshot = await getDocs(query(
        colRef,
        where('PROGRAMA', '==', programa),
        where('TIPO', '==', 'MÓDULO')
    ));
    const modulosOrdenados = modulosSnapshot.docs
        .map(moduloDoc => ({ id: moduloDoc.id, ...moduloDoc.data() }))
        .sort((a, b) => (parseInt(a['Modulo Orden'], 10) || 0) - (parseInt(b['Modulo Orden'], 10) || 0));
    const indiceOrigen = modulosOrdenados.findIndex(modulo => modulo.id === moduloId);
    if (indiceOrigen < 0) throw new Error('El módulo seleccionado ya no pertenece al programa.');

    return {
        moduloOrigen,
        programa,
        ordenOrigen,
        modulosObjetivo: modulosOrdenados.slice(indiceOrigen)
    };
}

window.actualizarCampoModuloCascada = async (moduloId, campo) => {
    const camposPermitidos = {
        Docente: 'docentes',
        'NRC Semilla': 'NRC Semilla',
        NRC: 'NRC',
        '#Participantes Objetivo': 'participantes objetivo'
    };
    const descripcion = camposPermitidos[campo];
    if (!descripcion) {
        console.error(`Campo no permitido para actualización en cascada: ${campo}`);
        alert('No se puede actualizar ese campo en cascada.');
        return;
    }

    try {
        const { moduloOrigen, programa, ordenOrigen, modulosObjetivo } = await obtenerModuloYModulosSiguientes(moduloId);
        const valorOrigen = moduloOrigen[campo];
        if (valorOrigen === undefined || valorOrigen === null || String(valorOrigen).trim() === '') {
            alert(`El campo ${campo} del módulo seleccionado está vacío. Complételo antes de aplicar la actualización.`);
            return;
        }

        const pregunta = `¿Copiar ${campo} "${valorOrigen}" desde el módulo ${ordenOrigen} a ese módulo y los ${modulosObjetivo.length - 1} siguientes de "${programa}"?\n\nNo se modificarán módulos anteriores ni otros programas.`;
        if (!confirm(pregunta)) return;

        const batch = writeBatch(db);
        modulosObjetivo.forEach(modulo => {
            const actualizacion = {
                [campo]: valorOrigen,
                timestamp: new Date()
            };
            if (campo === 'Docente') {
                actualizacion.Docente_DNI = Object.prototype.hasOwnProperty.call(moduloOrigen, 'Docente_DNI')
                    ? moduloOrigen.Docente_DNI
                    : String(valorOrigen).split(',').map(nombre => teacherNameDniMap[nombre.trim().toUpperCase()] || '').join(', ');
            }
            batch.set(doc(db, 'programaciones', modulo.id), actualizacion, { merge: true });
        });

        await batch.commit();
        alert(`✅ ${descripcion} actualizado en ${modulosObjetivo.length} módulo(s), desde el módulo ${ordenOrigen}.`);
    } catch (error) {
        console.error(`Error al actualizar ${campo} en cascada:`, error);
        alert(`❌ No se pudo actualizar ${campo} en cascada: ${error.message}`);
    }
};

window.inicializarParticipantesCascada = async (moduloId) => {
    try {
        const { programa, ordenOrigen, modulosObjetivo } = await obtenerModuloYModulosSiguientes(moduloId);
        const pregunta = `¿Poner a 0 los campos ${CAMPOS_SUMATORIA.join(', ')} del módulo ${ordenOrigen} y los ${modulosObjetivo.length - 1} siguientes de "${programa}"?\n\nTambién se pondrá a 0 el total de participantes. No se modificarán módulos anteriores ni otros programas.`;
        if (!confirm(pregunta)) return;

        const actualizacion = Object.fromEntries(CAMPOS_PARTICIPANTES_A_CERO.map(campo => [campo, 0]));
        actualizacion.timestamp = new Date();
        const batch = writeBatch(db);
        modulosObjetivo.forEach(modulo => {
            batch.set(doc(db, 'programaciones', modulo.id), actualizacion, { merge: true });
        });

        await batch.commit();
        alert(`✅ Campos de participantes inicializados a 0 en ${modulosObjetivo.length} módulo(s), desde el módulo ${ordenOrigen}.`);
    } catch (error) {
        console.error('Error al inicializar participantes en cascada:', error);
        alert(`❌ No se pudieron inicializar los campos de participantes: ${error.message}`);
    }
};



// ============ FUNCIÓN AUXILIAR PARA CALCULAR FECHA DE FIN ============
function calcularFechaFinModulo(modulo) {
    const duracion = parseInt(modulo["Duracion"]) || 0;
    const diasHoras = calcularHorasPorDia(modulo); // { "Lun": 2, "Mié": 3, ... }
    const diasAbreviados = Object.keys(diasHoras); // ["Lun", "Mié", ...]

    if (!modulo["Fecha de inicio"] || !modulo["Fecha de inicio"].trim() || diasAbreviados.length === 0) {
        return modulo["Fecha de fin"] || ""; // Retornar la actual si no hay datos
    }

    let fechaFin = new Date(modulo["Fecha de inicio"] + "T00:00:00");
    let horasAcumuladas = 0;
    let safety = 0;
    const diasSemana = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

    while (horasAcumuladas < duracion && safety < 500) {
        const iso = fechaFin.toISOString().split('T')[0];
        const diaNumero = fechaFin.getDay();
        const diaAbrev = diasSemana[diaNumero];

        // Solo sumar horas si NO es feriado Y el módulo tiene clase ese día
        if (!FERIADOS_2026.includes(iso) && diasAbreviados.includes(diaAbrev)) {
            const horasDelDia = diasHoras[diaAbrev];
            horasAcumuladas += horasDelDia;
        }

        if (horasAcumuladas < duracion) fechaFin.setDate(fechaFin.getDate() + 1);
        safety++;
    }

    return fechaFin.toISOString().split('T')[0];
}

// Función auxiliar para calcular horas por día de un módulo

// Devuelve un mapa de {día: horas} basado en el horario
// Ej: { "Lun": 2, "Mié": 3, "Vie": 3 }
function calcularHorasPorDia(modulo) {
    const horarioStr = modulo.Horario || "";
    if (!horarioStr) return {};

    const diasHoras = {}; // { "Lun": 2, "Mié": 3, ... }
    const bloques = horarioStr.split(' | ').filter(b => b.trim());

    console.log(`[CALC HORAS] Horario: "${horarioStr}"`);
    console.log(`[CALC HORAS] Bloques encontrados: ${bloques.length}`);

    bloques.forEach((bloqueTexto, idx) => {
        if (!bloqueTexto.trim()) return;
        
        // Parse: "BLOQUE: ONLINE: Lun-Mar (08:00 a 10:00)"
        const match = bloqueTexto.match(/BLOQUE: (.*?): (.*?) \((.*?) a (.*?)\)/);
        if (!match) return;

        const [_, tipo, diasStr, horaIni, horaFin] = match;
        const dias = diasStr.split('-').map(d => d.trim());
        const horas = (new Date(`2026-01-01T${horaFin}`) - new Date(`2026-01-01T${horaIni}`)) / 3600000;

        console.log(`[CALC HORAS] Bloque ${idx + 1} (${tipo}): ${diasStr} (${horaIni} a ${horaFin}) = ${horas} horas`);

        // Asignar las mismas horas a cada día
        dias.forEach(dia => {
            diasHoras[dia] = horas;
        });
    });

    console.log(`[CALC HORAS] Mapa día-horas:`, diasHoras);
    return diasHoras;

}



// Nueva función para actualizar cascada desde un módulo específico

window.actualizarCascadaDesdeModulo = async (moduloId, nombrePrograma) => {

    if (!confirm(`¿Actualizar fechas en cascada desde este módulo?\n\nEsto recalculará las fechas de este módulo y todos los siguientes, considerando:\n- La fecha de inicio que ingresaste\n- Duración y horario del módulo\n- Feriados\n- 7 días de break entre módulos`)) return;

    try {

        // 1. Obtener la fecha de inicio del campo input en la tabla
        const inputFechaInicio = document.querySelector(`input[data-modulo-id="${moduloId}"].fecha-modulo-inicio`);
        let fechaInicioEditada = inputFechaInicio ? inputFechaInicio.value : null;

        // 2. Obtener el módulo actual desde Firebase
        const snap = await getDoc(doc(db, "programaciones", moduloId));

        if (!snap.exists()) {

            alert("Error: No se encontró el módulo.");

            return;

        }

        const moduloActual = snap.data();
        const ordenActual = parseInt(moduloActual["Modulo Orden"]) || 0;

        // 3. Si se editó la fecha de inicio en el input, actualizar en Firebase primero
        if (fechaInicioEditada && fechaInicioEditada !== moduloActual["Fecha de inicio"]) {
            await setDoc(doc(db, "programaciones", moduloId), {
                "Fecha de inicio": fechaInicioEditada
            }, { merge: true });
            moduloActual["Fecha de inicio"] = fechaInicioEditada;
        }

        // 4. Validar que tenemos fecha de inicio
        const fechaInicio = moduloActual["Fecha de inicio"];
        if (!fechaInicio || fechaInicio.trim() === "") {

            alert("⚠️ El módulo debe tener una fecha de inicio definida.");

            return;

        }

        // 5. Obtener todos los módulos del programa

        const q = query(colRef, where("PROGRAMA", "==", nombrePrograma), where("TIPO", "==", "MÓDULO"));

        const snapModulos = await getDocs(q);

        const modulos = [];

        snapModulos.forEach(doc => {

            modulos.push({ id: doc.id, ...doc.data() });

        });

        

        // Ordenar por "Modulo Orden"

        const modulosOrdenados = modulos.sort((a, b) =>

            (parseInt(a["Modulo Orden"]) || 0) - (parseInt(b["Modulo Orden"]) || 0)

        );

        

        // Procesar desde el módulo actual hacia adelante

        const batch = writeBatch(db);

        let fechaActual = moduloActual["Fecha de inicio"];

        

        if (!fechaActual) {

            alert("⚠️ El módulo debe tener una fecha de inicio definida.");

            return;

        }

        

        for (let i = 0; i < modulosOrdenados.length; i++) {

            const mod = modulosOrdenados[i];

            const orden = parseInt(mod["Modulo Orden"]) || 0;

            

            // Solo procesar módulos desde el actual hacia adelante

            if (orden < ordenActual) continue;

            

            // Para el primer módulo a procesar, usar su fecha de inicio

            // Para los demás, calcular basándose en el anterior

            if (orden === ordenActual) {

                fechaActual = moduloActual["Fecha de inicio"];

            } else if (i > 0) {

                // Comenzar 7 días después del fin del módulo anterior

                const modAnterior = modulosOrdenados[i - 1];

                if (modAnterior["Fecha de fin"]) {

                    let fechaInicio = new Date(modAnterior["Fecha de fin"] + "T00:00:00");

                    fechaInicio.setDate(fechaInicio.getDate() + 7);

                    

                    // Saltar feriados

                    while (FERIADOS_2026.includes(fechaInicio.toISOString().split('T')[0])) {

                        fechaInicio.setDate(fechaInicio.getDate() + 1);

                    }

                    

                    fechaActual = fechaInicio.toISOString().split('T')[0];

                }

            }

            

            // Calcular fecha de fin basándose en duración y horario

            mod["Fecha de inicio"] = fechaActual;

            mod["Fecha de fin"] = calcularFechaFinModulo(mod);

            

            const fechaFinStr = mod["Fecha de fin"];

            

            // Actualizar módulo en Firebase

            batch.set(doc(db, "programaciones", mod.id), {

                "Fecha de inicio": fechaActual,

                "Fecha de fin": fechaFinStr,

                timestamp: new Date()

            }, { merge: true });

        }

        

        await batch.commit();

        alert("✅ Fechas actualizadas en cascada correctamente.");

        loadAdminTable();

    } catch (err) {

        console.error("Error al actualizar cascada:", err);

        alert("❌ Error: " + err.message);

    }

};



document.getElementById('btnExportExcel').onclick = async () => {

    const snap = await getDocs(colRef);

    const cols = ["TIPO", "CODIGO-PROGRAMA", ...CAMPOS_CABECERA, ...CAMPOS_GESTION, ...CAMPOS_CHECKBOX];

    const data = snap.docs.map(d => {

        const obj = {};

        cols.forEach(c => obj[c] = d.data()[c] || "");

        return obj;

    });

    const ws = XLSX.utils.json_to_sheet(data);

    const wb = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(wb, ws, "Data");

    XLSX.writeFile(wb, "Export_CTTC.xlsx");

};



document.getElementById('importExcel').onchange = (e) => {

    const reader = new FileReader();

    reader.onload = async (evt) => {

        const wb = XLSX.read(new Uint8Array(evt.target.result), { type: 'array' });

        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);

        if (confirm(`Importar ${rows.length} registros?`)) {

            const batch = writeBatch(db);

            rows.forEach(r => batch.set(doc(collection(db, "programaciones")), { ...r, timestamp: new Date() }));

            await batch.commit();

            location.reload();

        }

    };

    reader.readAsArrayBuffer(e.target.files[0]);

};



// 8. DASHBOARD / INFORME MENSUAL
let dashboardSelectedCompanies = [];
let dashboardHasInit = false;
window.lastDashboardDocs = [];
const dashboardCardState = {}; // Estado para filtros individuales de tarjetas
let dashboardGeneralMode = 'raw'; // 'raw' (Datos Reales) | 'adjusted' (Con Filtros)
let dashboardShowHours = false; // Control de visibilidad de Horas-Alumno
let dashboardShowNRC = false; // Control de visibilidad de Cant. NRC
let dashboardShowPatrocinio = false; // Control de visibilidad de Patrocinio
let dashboardShowBeca = false; // Control de visibilidad de Beca
let dashboardShowPago = false; // Control de visibilidad de Pago
let dashboardShowIngresoPatrocinio = false; // Control de visibilidad de Ingreso Patrocinio
let dashboardShowIngresoPago = false; // Control de visibilidad de Ingreso Pago
const dashboardHistoricalSeriesVisibility = {
    pago: new Set(),
    patrocinio: new Set(),
    total: new Set()
};
let dashboardHideGoals = false; // Control de visibilidad de Metas y %
let dashboardShowAllNRCs = false; // Estado para mostrar todos los NRCs en la tabla detallada
let dashboardSelectedYear = new Date().getFullYear().toString(); // Año seleccionado por defecto
let dashboardSelectedMonth = 'all'; // Mes seleccionado por defecto
let dashboardArchivedYears = new Set();
let dashboardCompareYears = new Set();
let dashboardArchiveStateInitialized = false;

const MESES = {
    "01": "Enero", "02": "Febrero", "03": "Marzo", "04": "Abril",
    "05": "Mayo", "06": "Junio", "07": "Julio", "08": "Agosto",
    "09": "Septiembre", "10": "Octubre", "11": "Noviembre", "12": "Diciembre"
};
const ORDERED_MONTH_KEYS = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];
const METAS_MENSUALES_2026 = {
    "01": { students: 150, income: 60834 },
    "02": { students: 180, income: 133837 },
    "03": { students: 250, income: 133837 },
    "04": { students: 200, income: 133837 },
    "05": { students: 220, income: 133837 },
    "06": { students: 210, income: 133837 },
    "07": { students: 280, income: 133837 },
    "08": { students: 300, income: 133837 },
    "09": { students: 240, income: 133837 },
    "10": { students: 230, income: 133837 },
    "11": { students: 200, income: 133837 },
    "12": { students: 180, income: 60834 }
};
let dashboardGoalsByYear = {};

function getMonthlyGoals(year) {
    const savedGoals = dashboardGoalsByYear[year];
    const defaults = Number(year) <= 2026 ? METAS_MENSUALES_2026 : {};
    const goals = {};

    ORDERED_MONTH_KEYS.forEach(monthKey => {
        const monthGoals = savedGoals?.[monthKey] || defaults[monthKey] || {};
        const hasCategoryGoals = [
            "studentsPatrocinio",
            "studentsPagantes",
            "incomePatrocinio",
            "incomePagantes"
        ].some(key => monthGoals[key] !== undefined);
        const legacyStudents = Number(monthGoals.students) || 0;
        const legacyIncome = Number(monthGoals.income) || 0;
        const studentsPagantes = hasCategoryGoals
            ? Number(monthGoals.studentsPagantes) || 0
            : Math.round(legacyStudents * 0.08);
        const incomePagantes = hasCategoryGoals
            ? Number(monthGoals.incomePagantes) || 0
            : Math.round(legacyIncome * 0.2 * 100) / 100;
        const studentsPatrocinio = hasCategoryGoals
            ? Number(monthGoals.studentsPatrocinio) || 0
            : legacyStudents - studentsPagantes;
        const incomePatrocinio = hasCategoryGoals
            ? Number(monthGoals.incomePatrocinio) || 0
            : legacyIncome - incomePagantes;

        goals[monthKey] = {
            studentsPatrocinio,
            studentsPagantes,
            students: studentsPatrocinio + studentsPagantes,
            incomePatrocinio,
            incomePagantes,
            income: incomePatrocinio + incomePagantes
        };
    });

    return goals;
}

function listenForDashboardGoals() {
    onSnapshot(dashboardGoalsColRef, snapshot => {
        const previousArchivedYears = dashboardArchivedYears;
        dashboardGoalsByYear = {};
        dashboardArchivedYears = new Set();
        snapshot.docs.forEach(goalDoc => {
            const data = goalDoc.data();
            if (data.months && typeof data.months === 'object') {
                dashboardGoalsByYear[goalDoc.id] = data.months;
            }
            if (data.archived === true) dashboardArchivedYears.add(goalDoc.id);
        });

        if (!dashboardArchiveStateInitialized) {
            dashboardCompareYears = new Set(dashboardArchivedYears);
            dashboardArchiveStateInitialized = true;
        } else {
            dashboardArchivedYears.forEach(year => {
                if (!previousArchivedYears.has(year)) dashboardCompareYears.add(year);
            });
            previousArchivedYears.forEach(year => {
                if (!dashboardArchivedYears.has(year)) dashboardCompareYears.delete(year);
            });
        }
        Object.values(dashboardHistoricalSeriesVisibility).forEach(years => {
            years.forEach(year => {
                if (!dashboardArchivedYears.has(year) && !MANUAL_HISTORICAL_YEARS.has(year)) years.delete(year);
            });
        });
        if (window.lastDashboardDocs.length > 0) {
            renderDashboard(window.lastDashboardDocs);
        }
    }, error => {
        console.error("Error al cargar las metas del dashboard:", error);
        if (error.code === 'permission-denied') {
            alert("Firestore rechazó la lectura de dashboardMetas. Publique las reglas actualizadas de firestore.rules en el proyecto programacion-cttc y vuelva a cargar la página.");
        } else {
            alert(`No se pudieron cargar las metas del dashboard (${error.code || error.message}). Verifique su conexión e inténtelo de nuevo.`);
        }
    });
}

const HISTORICO_INGRESOS = {
    "2021": { "01": 18700, "02": 16655, "03": 17280, "04": 14110, "05": 29150, "06": 16460, "07": 27210, "08": 20020, "09": 26420, "10": 23838, "11": 24020, "12": 15165 },
    "2022": { "01": 17258, "02": 11045, "03": 29107, "04": 15747, "05": 38989, "06": 6000, "07": 20400, "08": 15971, "09": 24605, "10": 5000, "11": 115622, "12": 8100 },
    "2023": { "01": 24278, "02": 29318, "03": 33900, "04": 38407, "05": 52371, "06": 25900, "07": 18071, "08": 20733, "09": 47860, "10": 17318, "11": 19960, "12": 8978 },
    "2024": { "01": 14133, "02": 9661, "03": 3149, "04": 8600, "05": 17896, "06": 12878, "07": 15492, "08": 15468, "09": 13518, "10": 12250, "11": 29618, "12": 25318 },
    "2025": { "01": 14063, "02": 9952, "03": 8712, "04": 4770, "05": 26886, "06": 14935, "07": 2601, "08": 22610, "09": 22560, "10": 42023, "11": 39325, "12": 35528 }
};

const HISTORICO_INGRESOS_PATROCINIO = {
    "2021": { "01": 0, "02": 0, "03": 0, "04": 0, "05": 0, "06": 0, "07": 0, "08": 0, "09": 0, "10": 0, "11": 0, "12": 0 },
    "2022": { "01": 0, "02": 0, "03": 0, "04": 0, "05": 0, "06": 0, "07": 0, "08": 0, "09": 0, "10": 0, "11": 0, "12": 0 },
    "2023": { "01": 0, "02": 0, "03": 0, "04": 0, "05": 14820, "06": 16050, "07": 21900, "08": 23070, "09": 27900, "10": 18600, "11": 31440, "12": 11700 },
    "2024": { "01": 30600, "02": 23070, "03": 22590, "04": 14760, "05": 20160, "06": 31290, "07": 39990, "08": 39270, "09": 54870, "10": 59130, "11": 67098, "12": 44520 },
    "2025": { "01": 60660, "02": 60421, "03": 76014, "04": 103000, "05": 124522, "06": 96336, "07": 112051, "08": 91359, "09": 106142, "10": 119376, "11": 103923, "12": 46292 }
};

const MANUAL_HISTORICAL_YEARS = new Set(Object.keys(HISTORICO_INGRESOS));

function getDashboardHistoricalIncomeSeries(year) {
    if (HISTORICO_INGRESOS[year] && HISTORICO_INGRESOS_PATROCINIO[year]) {
        return {
            pago: HISTORICO_INGRESOS[year],
            patrocinio: HISTORICO_INGRESOS_PATROCINIO[year],
            total: Object.fromEntries(ORDERED_MONTH_KEYS.map(month => [
                month,
                HISTORICO_INGRESOS[year][month] + HISTORICO_INGRESOS_PATROCINIO[year][month]
            ]))
        };
    }

    const report = getDashboardYearComparison(window.lastDashboardDocs, year);
    return {
        pago: Object.fromEntries(ORDERED_MONTH_KEYS.map(month => [month, report[month].ingresoPago])),
        patrocinio: Object.fromEntries(ORDERED_MONTH_KEYS.map(month => [month, report[month].ingresoPatrocinio])),
        total: Object.fromEntries(ORDERED_MONTH_KEYS.map(month => [month, report[month].income]))
    };
}

function getArchivedDashboardYearsWithData(docs) {
    const availableYears = new Set(docs
        .map(item => (item['Fecha de inicio'] || '').split('-')[0])
        .filter(year => /^\d{4}$/.test(year)));
    return [...dashboardArchivedYears]
        .filter(year => availableYears.has(year))
        .sort((a, b) => Number(a) - Number(b));
}

function getDashboardHistoricalYearsWithData(docs) {
    return [...new Set([
        ...MANUAL_HISTORICAL_YEARS,
        ...getArchivedDashboardYearsWithData(docs)
    ])].sort((a, b) => Number(a) - Number(b));
}

function createMonthlyStructure() {
    const structure = {};
    for (const monthKey in MESES) {
        structure[monthKey] = { students: 0, income: 0, hours: 0, nrcCount: 0, beca: 0, pago: 0, patrocinio: 0, ingresoPatrocinio: 0, ingresoPago: 0 };
    }
    structure.total = { students: 0, income: 0, hours: 0, nrcCount: 0, beca: 0, pago: 0, patrocinio: 0, ingresoPatrocinio: 0, ingresoPago: 0 };
    return structure;
}

function getDashboardYearComparison(docs, year) {
    const report = createMonthlyStructure();

    docs.forEach(doc => {
        const startDate = doc['Fecha de inicio'] || '';
        if (!startDate.startsWith(`${year}-`)) return;

        const month = startDate.split('-')[1];
        if (!MESES[month] || (dashboardSelectedMonth !== 'all' && month !== dashboardSelectedMonth)) return;

        const company = doc.EMPRESA || 'Sin Empresa';
        if (!dashboardSelectedCompanies.includes(company)) return;

        const students = parseInt(doc['#Participantes Real Total'] || 0, 10);
        const priceSinfo = parseFloat(doc['Precio Sinfo'] || 0);
        const duration = parseInt(doc.Duracion || doc['Duración'] || 0, 10);
        const beca = parseInt(doc.Part_Beca || 0, 10);
        const pagoPrograma = parseInt(doc.Part_Pago_Programa || 0, 10);
        const pagoCurso = parseInt(doc.Part_Pago_Curso || 0, 10);
        const pago = pagoPrograma + pagoCurso;
        const price20desc = parseFloat(doc['Precio Sinfo - 20% Desc.'] || priceSinfo * 0.8);
        const price25desc = parseFloat(doc['Precio Sinfo - 25% Desc.'] || priceSinfo * 0.75);
        const getPrice = option => option === '20_desc' ? price20desc : option === '25_desc' ? price25desc : priceSinfo;
        const ingresoPago = pagoPrograma * getPrice(doc.Part_Pago_Programa_Price_Option || 'sinfo')
            + pagoCurso * getPrice(doc.Part_Pago_Curso_Price_Option || 'sinfo');
        const patrocinio = students - beca - pago;
        const ingresoPatrocinio = patrocinio * priceSinfo;
        const values = {
            students,
            income: ingresoPatrocinio + ingresoPago,
            hours: students * duration,
            nrcCount: doc.NRC ? 1 : 0,
            beca,
            pago,
            patrocinio,
            ingresoPatrocinio,
            ingresoPago
        };

        if (dashboardGeneralMode === 'adjusted') {
            const state = dashboardCardState[company] || {};
            if (state.noSumStudents || state.noSumNRC) {
                values.students = 0;
                values.hours = 0;
                values.beca = 0;
                values.pago = 0;
                values.patrocinio = 0;
            }
            if (state.noSumNRC) values.nrcCount = 0;
            if (state.incomeDeduction > 0) {
                const factor = (100 - state.incomeDeduction) / 100;
                values.income *= factor;
                values.ingresoPatrocinio *= factor;
                values.ingresoPago *= factor;
            }
        }

        Object.keys(values).forEach(key => {
            report[month][key] += values[key];
            report.total[key] += values[key];
        });
    });

    return report;
}

function renderDashboard(docs) {
    window.lastDashboardDocs = docs; // Guardar referencia para filtrado
    const dashboardContainer = document.getElementById('dashboardContainer');
    const controlsContainer = document.getElementById('dashboardControls');
    
    if (!dashboardContainer) return;

    // 1. Obtener lista de empresas únicas presentes en la data
    const allCompanies = [...new Set(docs.map(d => d.EMPRESA || "Sin Empresa").filter(Boolean))].sort();

    // 1b. Obtener lista de años únicos presentes en la data
    const allYears = [...new Set(docs.map(d => {
        if (!d['Fecha de inicio']) return null;
        return d['Fecha de inicio'].split('-')[0];
    }).filter(year => /^\d{4}$/.test(year)))].sort().reverse();

    // Asegurar que el año seleccionado sea válido o por defecto el más reciente
    if (allYears.length > 0 && !allYears.includes(dashboardSelectedYear)) {
        if (!dashboardHasInit) dashboardSelectedYear = allYears[0];
    }

    // 2. Inicializar selección (todas marcadas por defecto al inicio)
    if (!dashboardHasInit) {
        dashboardSelectedCompanies = [...allCompanies];
        dashboardHasInit = true;
    }

    // 3. Renderizar Controles (Checkboxes + Selector de Año)
    if (controlsContainer) {
        const checkboxesHTML = allCompanies.map(c => {
            const checked = dashboardSelectedCompanies.includes(c) ? 'checked' : '';
            return `
                <label style="display:inline-flex; align-items:center; gap:6px; font-size:0.8rem; background:white; padding:5px 10px; border:1px solid #cbd5e1; border-radius:15px; cursor:pointer; user-select:none;">
                    <input type="checkbox" value="${c}" ${checked} onchange="toggleDashboardCompany(this)">
                    ${c}
                </label>
            `;
        }).join('');

        const monthOptions = ['all', ...ORDERED_MONTH_KEYS].map(m => 
            `<option value="${m}" ${m === dashboardSelectedMonth ? 'selected' : ''}>${m === 'all' ? 'Todos los meses' : MESES[m]}</option>`
        ).join('');

        const selectableYears = new Set([
            ...allYears,
            ...Object.keys(dashboardGoalsByYear),
            "2026",
            "2027",
            new Date().getFullYear().toString(),
            (new Date().getFullYear() + 1).toString(),
            (Number(dashboardSelectedYear) + 1).toString()
        ]);
        const yearOptions = [...selectableYears]
            .sort((a, b) => Number(b) - Number(a))
            .map(y => `<option value="${y}" ${y === dashboardSelectedYear ? 'selected' : ''}>${y}</option>`)
            .join('');
        const monthlyGoals = getMonthlyGoals(dashboardSelectedYear);
        const archivedYearOptions = allYears.filter(year => dashboardArchivedYears.has(year));
        const isSelectedYearArchived = dashboardArchivedYears.has(dashboardSelectedYear);
        const archiveButtonDisabled = !allYears.includes(dashboardSelectedYear);
        const comparisonOptions = archivedYearOptions
            .filter(year => year !== dashboardSelectedYear)
            .map(year => `
                <label style="display:inline-flex; align-items:center; gap:5px; padding:4px 8px; border:1px solid #cbd5e1; border-radius:14px; background:white; cursor:pointer;">
                    <input type="checkbox" ${dashboardCompareYears.has(year) ? 'checked' : ''} onchange="toggleDashboardCompareYear('${year}', this.checked)">
                    ${year}
                </label>
            `).join('');

        controlsContainer.innerHTML = `
            <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; margin-bottom:15px; border-bottom:1px solid #e2e8f0; padding-bottom:10px; gap:10px;">
                <div style="display:flex; align-items:center; gap:10px;">
                    <strong style="font-size:0.9rem; color:#334155;">Año:</strong>
                    <select onchange="changeDashboardYear(this.value)" style="padding:5px 10px; border-radius:6px; border:1px solid #cbd5e1; font-weight:bold; color:#0f172a; cursor:pointer;">
                        ${yearOptions}
                    </select>
                    <strong style="font-size:0.9rem; color:#334155; margin-left:10px;">Mes:</strong>
                    <select onchange="changeDashboardMonth(this.value)" style="padding:5px 10px; border-radius:6px; border:1px solid #cbd5e1; font-weight:bold; color:#0f172a; cursor:pointer;">
                        ${monthOptions}
                    </select>
                </div>
                <div style="display:flex; gap:10px;">
                    <strong style="font-size:0.9rem; color:#334155;">Empresas:</strong>
                    <button onclick="setAllDashboardCompanies(true)" style="font-size:0.75rem; color:#0ea5e9; background:none; border:none; cursor:pointer; text-decoration:underline;">Todas</button>
                    <button onclick="setAllDashboardCompanies(false)" style="font-size:0.75rem; color:#64748b; background:none; border:none; cursor:pointer; text-decoration:underline;">Ninguna</button>
                </div>
            </div>
            <div style="display:flex; flex-wrap:wrap; align-items:center; gap:10px; margin-bottom:15px;">
                <strong style="font-size:0.85rem; color:#334155;">Estado del año ${dashboardSelectedYear}:</strong>
                <button type="button" onclick="toggleDashboardYearArchive('${dashboardSelectedYear}', ${!isSelectedYearArchived})" ${archiveButtonDisabled ? 'disabled' : ''} style="padding:7px 12px; color:white; background:${isSelectedYearArchived ? '#0ea5e9' : '#64748b'}; border:0; border-radius:6px; cursor:${archiveButtonDisabled ? 'not-allowed' : 'pointer'}; opacity:${archiveButtonDisabled ? '0.55' : '1'};">
                    ${isSelectedYearArchived ? '↩ Reactivar año' : 'Archivar año'}
                </button>
                <span style="font-size:0.78rem; color:#64748b;">${isSelectedYearArchived ? 'Histórico; los datos se conservan y siguen visibles.' : 'Activo; archivar no borra ni mueve registros.'}</span>
            </div>
            <div style="display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin-bottom:15px; padding:10px; background:white; border:1px solid #cbd5e1; border-radius:8px;">
                <strong style="font-size:0.85rem; color:#334155;">Comparar con años históricos:</strong>
                ${comparisonOptions || '<span style="font-size:0.8rem; color:#64748b;">Aún no hay años archivados con registros.</span>'}
                <span style="font-size:0.75rem; color:#64748b;">Selecciona los años y genera los gráficos para comparar sus datos mensuales.</span>
            </div>
            <details style="margin-bottom:15px; padding:12px; background:white; border:1px solid #93c5fd; border-radius:8px;">
                <summary style="cursor:pointer; font-weight:700; color:#1d4ed8;">✏️ Administrar metas anuales</summary>
                <label style="display:flex; align-items:center; gap:8px; margin-top:12px; font-weight:600; color:#334155;">
                    Año de las metas:
                    <select onchange="changeDashboardYear(this.value)" style="padding:6px 10px; border:1px solid #cbd5e1; border-radius:6px; font-weight:600;">
                        ${yearOptions}
                    </select>
                </label>
                <form onsubmit="saveDashboardGoals(event, '${dashboardSelectedYear}')">
                    <p style="font-size:0.8rem; color:#64748b;">El total de alumnos e ingresos se calculará como Patrocinio + Pagantes. Las Becas se mantienen aparte.</p>
                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:8px; margin-top:12px;">
                        ${ORDERED_MONTH_KEYS.map(monthKey => `
                            <div style="padding:8px; border:1px solid #e2e8f0; border-radius:6px; font-size:0.75rem;">
                                <strong style="display:block; margin-bottom:6px;">${MESES[monthKey]}</strong>
                                <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px;">
                                    <label>Alumnos Patrocinio <input type="number" min="0" step="1" name="studentsPatrocinio-${monthKey}" value="${monthlyGoals[monthKey].studentsPatrocinio}" required style="width:100%; box-sizing:border-box;"></label>
                                    <label>Alumnos Pagantes <input type="number" min="0" step="1" name="studentsPagantes-${monthKey}" value="${monthlyGoals[monthKey].studentsPagantes}" required style="width:100%; box-sizing:border-box;"></label>
                                    <label>Ingresos Patrocinio <input type="number" min="0" step="0.01" name="incomePatrocinio-${monthKey}" value="${monthlyGoals[monthKey].incomePatrocinio}" required style="width:100%; box-sizing:border-box;"></label>
                                    <label>Ingresos Pagantes <input type="number" min="0" step="0.01" name="incomePagantes-${monthKey}" value="${monthlyGoals[monthKey].incomePagantes}" required style="width:100%; box-sizing:border-box;"></label>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                    <button type="submit" style="width:100%; margin-top:12px; padding:9px; background:#10b981; color:white; border:none; border-radius:6px; cursor:pointer; font-weight:600;">Guardar metas ${dashboardSelectedYear}</button>
                </form>
            </details>
            <div style="display:flex; flex-wrap:wrap; gap:8px;">${checkboxesHTML}</div>
        `;
    }

    const reports = {
        general: createMonthlyStructure()
    };
    allCompanies.forEach(c => {
        reports[c] = createMonthlyStructure();
    });

    docs.forEach(doc => {
        // Procesar solo registros del año SELECCIONADO
        if (!doc['Fecha de inicio'] || !doc['Fecha de inicio'].startsWith(dashboardSelectedYear)) return;

        const month = doc['Fecha de inicio'].split('-')[1];
        if (!month || !MESES[month]) return;

        // Filtro de Mes
        if (dashboardSelectedMonth !== 'all' && month !== dashboardSelectedMonth) return;

        // --- VARIABLES BASE ---
        const company = doc['EMPRESA'] || "Sin Empresa";
        const students = parseInt(doc['#Participantes Real Total'] || 0);
        const priceSinfo = parseFloat(doc['Precio Sinfo'] || 0);
        const duration = parseInt(doc['Duracion'] || doc['Duración'] || 0);
        
        const beca = parseInt(doc['Part_Beca'] || 0);

        // --- CÁLCULO DE INGRESOS POR PAGO CON PRECIOS DIFERENCIADOS ---
        const pagoPrograma = parseInt(doc['Part_Pago_Programa'] || 0);
        const pagoCurso = parseInt(doc['Part_Pago_Curso'] || 0);
        const pago = pagoPrograma + pagoCurso;

        const optionPagoPrograma = doc['Part_Pago_Programa_Price_Option'] || 'sinfo';
        const optionPagoCurso = doc['Part_Pago_Curso_Price_Option'] || 'sinfo';

        // Precios con descuento. Si no existen, se calculan al vuelo.
        const price20desc = parseFloat(doc["Precio Sinfo - 20% Desc."] || (priceSinfo * 0.8));
        const price25desc = parseFloat(doc["Precio Sinfo - 25% Desc."] || (priceSinfo * 0.75));

        let priceForPagoPrograma = priceSinfo;
        if (optionPagoPrograma === '20_desc') priceForPagoPrograma = price20desc;
        else if (optionPagoPrograma === '25_desc') priceForPagoPrograma = price25desc;

        let priceForPagoCurso = priceSinfo;
        if (optionPagoCurso === '20_desc') priceForPagoCurso = price20desc;
        else if (optionPagoCurso === '25_desc') priceForPagoCurso = price25desc;

        const ingresoPago = (pagoPrograma * priceForPagoPrograma) + (pagoCurso * priceForPagoCurso);

        const patrocinio = students - beca - pago;
        
        // El ingreso por patrocinio sigue usando el precio Sinfo base.
        const ingresoPatrocinio = patrocinio * priceSinfo;
        const totalIncome = ingresoPatrocinio + ingresoPago; // Ingreso calculado
        const totalHours = students * duration;
        const hasNRC = !!doc.NRC;

        // --- LÓGICA DE ACUMULACIÓN GENERAL (EFECTIVA) ---
        let effStudents = students;
        let effIncome = totalIncome;
        let effHours = totalHours;
        let effHasNRC = hasNRC;
        let effBeca = beca;
        let effPago = pago;
        let effPatrocinio = patrocinio;
        let effIngresoPatrocinio = ingresoPatrocinio;
        let effIngresoPago = ingresoPago;

        let includeInGeneral = false;

        if (dashboardGeneralMode === 'adjusted') {
            // Solo incluir empresas clave si están seleccionadas
            if (allCompanies.includes(company) && dashboardSelectedCompanies.includes(company)) {
                includeInGeneral = true;
                const state = dashboardCardState[company] || { noSumStudents: false, noSumNRC: false, incomeDeduction: 0 };
                
                if (state.noSumNRC || state.noSumStudents) {
                    effHasNRC = state.noSumNRC ? false : effHasNRC;
                    effStudents = 0;
                    effHours = 0;
                    effBeca = 0;
                    effPago = 0;
                    effPatrocinio = 0;
                }
                if (state.incomeDeduction > 0) {
                    const factor = (100 - state.incomeDeduction) / 100;
                    effIncome *= factor;
                    effIngresoPatrocinio *= factor;
                    effIngresoPago *= factor;
                }
            }
        } else {
            // Modo RAW: Sumar todo lo que esté marcado en el filtro superior
            if (dashboardSelectedCompanies.includes(company)) {
                includeInGeneral = true;
            }
        }

        if (includeInGeneral) {
            const target = reports.general[month];
            target.students += effStudents;
            target.income += effIncome;
            target.hours += effHours;
            target.nrcCount += effHasNRC ? 1 : 0;
            target.beca += effBeca;
            target.pago += effPago;
            target.patrocinio += effPatrocinio;
            target.ingresoPatrocinio += effIngresoPatrocinio;
            target.ingresoPago += effIngresoPago;

            // Totales anuales
            reports.general.total.students += effStudents;
            reports.general.total.income += effIncome;
            reports.general.total.hours += effHours;
            reports.general.total.nrcCount += effHasNRC ? 1 : 0;
            reports.general.total.beca += effBeca;
            reports.general.total.pago += effPago;
            reports.general.total.patrocinio += effPatrocinio;
            reports.general.total.ingresoPatrocinio += effIngresoPatrocinio;
            reports.general.total.ingresoPago += effIngresoPago;
        }

        // --- ACUMULACIÓN POR EMPRESA (SIEMPRE RAW PARA LA TARJETA INDIVIDUAL) ---
        if (allCompanies.includes(company)) {
            const rep = reports[company][month];
            rep.students += students;
            rep.income += totalIncome;
            rep.hours += totalHours;
            rep.nrcCount += hasNRC ? 1 : 0;
            
            reports[company].total.students += students;
            reports[company].total.income += totalIncome;
            reports[company].total.hours += totalHours;
            reports[company].total.nrcCount += hasNRC ? 1 : 0;
        }
    });




    const detailedDocs = docs.filter(doc => {
        if (!doc['Fecha de inicio'] || !doc['Fecha de inicio'].startsWith(dashboardSelectedYear)) return false;
        const month = doc['Fecha de inicio'].split('-')[1];
        if (dashboardSelectedMonth !== 'all' && month !== dashboardSelectedMonth) return false;
        
        const company = doc.EMPRESA || "Sin Empresa";
        if (!dashboardSelectedCompanies.includes(company)) return false;

        // En modo ajustado, la tabla solo debe mostrar las empresas de interés
        if (dashboardGeneralMode === 'adjusted') {
            return allCompanies.includes(company);
        }
        return true;
    });

    window.lastDashboardReports = reports;

    // Renderizar los reportes
    let dashboardHTML = renderReportCard(`Resumen General ${dashboardSelectedYear}`, reports.general);
    
    // Agregar contenedores para los gráficos justo debajo del resumen general
    dashboardHTML += `
        <div id="dynamicChartsContainer" style="grid-column: 1 / -1; display: flex; flex-direction: column; gap: 2rem;">
        </div>
    `;

    // Tabla detallada de NRCs
    dashboardHTML += renderDetailedNRCTable(detailedDocs);

    allCompanies.forEach(c => {
        dashboardHTML += renderReportCard(`Empresa: ${c}`, reports[c], c);
    });

    dashboardContainer.innerHTML = dashboardHTML;

    // Actualizar campo oculto con el total de NRCs
    const hiddenNRC = document.getElementById('hiddenTotalNRC');
    if (hiddenNRC) hiddenNRC.value = reports.general.total.nrcCount;
}


// Funciones globales para interacción con los filtros del dashboard
window.changeDashboardYear = (year) => {
    dashboardSelectedYear = year;
    renderDashboard(window.lastDashboardDocs);
};

window.toggleDashboardYearArchive = async (year, archived) => {
    const action = archived ? 'archivar' : 'reactivar';
    const message = archived
        ? `¿Archivar ${year}? Sus datos se conservarán y seguirán disponibles para consultas y comparaciones.`
        : `¿Reactivar ${year}? Dejará de clasificarse como histórico.`;
    if (!confirm(message)) return;

    try {
        await setDoc(doc(db, 'dashboardMetas', year), {
            archived,
            archiveUpdatedAt: new Date()
        }, { merge: true });
    } catch (error) {
        console.error(`Error al ${action} el año ${year}:`, error);
        alert(`No se pudo ${action} el año ${year}. ${error.message}`);
    }
};

window.toggleDashboardCompareYear = (year, checked) => {
    if (checked) dashboardCompareYears.add(year);
    else dashboardCompareYears.delete(year);
    renderDashboard(window.lastDashboardDocs);
};

window.saveDashboardGoals = async (event, year) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const monthlyGoals = {};

    for (const monthKey of ORDERED_MONTH_KEYS) {
        const studentsPatrocinio = Number(formData.get(`studentsPatrocinio-${monthKey}`));
        const studentsPagantes = Number(formData.get(`studentsPagantes-${monthKey}`));
        const incomePatrocinio = Number(formData.get(`incomePatrocinio-${monthKey}`));
        const incomePagantes = Number(formData.get(`incomePagantes-${monthKey}`));
        if (!Number.isFinite(studentsPatrocinio) || studentsPatrocinio < 0 || !Number.isInteger(studentsPatrocinio) ||
            !Number.isFinite(studentsPagantes) || studentsPagantes < 0 || !Number.isInteger(studentsPagantes) ||
            !Number.isFinite(incomePatrocinio) || incomePatrocinio < 0 ||
            !Number.isFinite(incomePagantes) || incomePagantes < 0) {
            alert(`Revise las metas de ${MESES[monthKey]}. Los valores deben ser números positivos o cero.`);
            return;
        }
        monthlyGoals[monthKey] = {
            studentsPatrocinio,
            studentsPagantes,
            incomePatrocinio,
            incomePagantes
        };
    }

    try {
        await setDoc(doc(db, "dashboardMetas", year), {
            months: monthlyGoals,
            updatedAt: new Date()
        });
        dashboardGoalsByYear[year] = monthlyGoals;
        renderDashboard(window.lastDashboardDocs);
        alert(`Las metas de ${year} se guardaron correctamente.`);
    } catch (error) {
        console.error(`Error al guardar las metas de ${year}:`, error);
        if (error.code === 'permission-denied') {
            alert("Firestore rechazó el guardado de dashboardMetas. Publique las reglas actualizadas de firestore.rules en el proyecto programacion-cttc y vuelva a intentarlo.");
        } else {
            alert(`No se pudieron guardar las metas de ${year} (${error.code || error.message}). Verifique su conexión e inténtelo de nuevo.`);
        }
    }
};

window.changeDashboardMonth = (month) => {
    dashboardSelectedMonth = month;
    renderDashboard(window.lastDashboardDocs);
};

window.toggleDashboardCompany = (el) => {
    const val = el.value;
    if (el.checked) {
        if (!dashboardSelectedCompanies.includes(val)) dashboardSelectedCompanies.push(val);
    } else {
        dashboardSelectedCompanies = dashboardSelectedCompanies.filter(c => c !== val);
    }
    // Re-renderizar usando los últimos datos guardados
    renderDashboard(window.lastDashboardDocs);
};

window.setAllDashboardCompanies = (state) => {
    const all = [...new Set(window.lastDashboardDocs.map(d => d.EMPRESA || "Sin Empresa").filter(Boolean))];
    dashboardSelectedCompanies = state ? all : [];
    renderDashboard(window.lastDashboardDocs);
};

window.toggleGeneralDashboardMode = () => {
    dashboardGeneralMode = dashboardGeneralMode === 'raw' ? 'adjusted' : 'raw';
    renderDashboard(window.lastDashboardDocs);
};

window.toggleDashboardHours = () => {
    dashboardShowHours = !dashboardShowHours;
    renderDashboard(window.lastDashboardDocs);
};

window.toggleDashboardNRC = () => {
    dashboardShowNRC = !dashboardShowNRC;
    renderDashboard(window.lastDashboardDocs);
};

window.toggleDashboardPatrocinio = () => {
    dashboardShowPatrocinio = !dashboardShowPatrocinio;
    renderDashboard(window.lastDashboardDocs);
};

window.toggleDashboardBeca = () => {
    dashboardShowBeca = !dashboardShowBeca;
    renderDashboard(window.lastDashboardDocs);
};

window.toggleDashboardPago = () => {
    dashboardShowPago = !dashboardShowPago;
    renderDashboard(window.lastDashboardDocs);
};

window.toggleDashboardIngresoPatrocinio = () => {
    dashboardShowIngresoPatrocinio = !dashboardShowIngresoPatrocinio;
    renderDashboard(window.lastDashboardDocs);
};

window.toggleDashboardIngresoPago = () => {
    dashboardShowIngresoPago = !dashboardShowIngresoPago;
    renderDashboard(window.lastDashboardDocs);
};

window.toggleDashboardGoals = () => {
    dashboardHideGoals = !dashboardHideGoals;
    renderDashboard(window.lastDashboardDocs);
};

window.toggleDashboardHistoricalSeries = (metric, year, checked) => {
    const years = dashboardHistoricalSeriesVisibility[metric];
    if (!years) {
        console.error(`Métrica histórica no reconocida: ${metric}`);
        return;
    }
    if (checked) years.add(year);
    else years.delete(year);
    renderDashboard(window.lastDashboardDocs);
};

window.toggleShowAllNRCs = () => {
    dashboardShowAllNRCs = !dashboardShowAllNRCs;
    renderDashboard(window.lastDashboardDocs);
};

window.downloadNRCTableImage = () => {
    const element = document.getElementById('detailedNRCTableContainer');
    if (!element) return;

    // Ocultar el botón de captura temporalmente para que no aparezca en la imagen
    const btn = element.querySelector('.btn-capture');
    if (btn) btn.style.display = 'none';

    html2canvas(element, {
        backgroundColor: "#ffffff",
        scale: 2, // Mayor resolución
        logging: false,
        useCORS: true
    }).then(canvas => {
        if (btn) btn.style.display = '';
        const link = document.createElement('a');
        const date = new Date().toISOString().split('T')[0];
        link.download = `Detalle_NRC_${dashboardSelectedYear}_Mes_${dashboardSelectedMonth}_${date}.png`;
        link.href = canvas.toDataURL("image/png");
        link.click();
    });
};

window.generateDynamicCharts = () => {
    const container = document.getElementById('dynamicChartsContainer');
    if (!container) return;
    
    container.innerHTML = '';
    
    const generalData = window.lastDashboardReports?.general;
    if (!generalData) return;

    const monthlyGoals = getMonthlyGoals(dashboardSelectedYear);
    const labels = ORDERED_MONTH_KEYS.map(k => MESES[k]);
    const chartsToCreate = [];
    const comparisonReports = [...dashboardCompareYears]
        .filter(year => dashboardArchivedYears.has(year) && year !== dashboardSelectedYear)
        .sort((a, b) => Number(a) - Number(b))
        .map(year => ({ year, data: getDashboardYearComparison(window.lastDashboardDocs, year) }));
    const comparisonColors = ['#64748b', '#a855f7', '#f97316', '#14b8a6', '#e11d48', '#0891b2'];
    
    // Gráfico 1: Alumnos y Metas (si no están ocultos)
    if (!dashboardHideGoals) {
        chartsToCreate.push({
            id: 'chartDynStudents',
            title: 'Tendencia y comparación histórica de alumnos vs Meta',
            datasets: [
                { label: `Alumnos ${dashboardSelectedYear}`, data: ORDERED_MONTH_KEYS.map(k => generalData[k].patrocinio + generalData[k].pago), borderColor: '#10b981', backgroundColor: 'rgba(16, 185, 129, 0.1)', fill: true, tension: 0.4, pointRadius: 3 },
                ...comparisonReports.map((item, index) => ({
                    label: `Alumnos ${item.year} (histórico)`,
                    data: ORDERED_MONTH_KEYS.map(k => item.data[k].patrocinio + item.data[k].pago),
                    borderColor: comparisonColors[index % comparisonColors.length],
                    borderDash: [4, 3],
                    fill: false,
                    tension: 0.2,
                    pointRadius: 2
                })),
                { label: 'Meta Alumnos', data: ORDERED_MONTH_KEYS.map(k => monthlyGoals[k].students), borderColor: '#94a3b8', borderDash: [5, 5], fill: false, tension: 0, pointRadius: 0 }
            ]
        });
    }

    // Gráfico 2: Ingresos Generales vs Meta
    chartsToCreate.push({
        id: 'chartDynIncome',
        title: 'Tendencia y comparación histórica de ingresos vs Meta',
        datasets: [
            { label: `Ingresos ${dashboardSelectedYear}`, data: ORDERED_MONTH_KEYS.map(k => generalData[k].income), borderColor: '#0ea5e9', backgroundColor: 'rgba(14, 165, 233, 0.1)', fill: true, tension: 0.4, pointRadius: 3 },
            ...comparisonReports.map((item, index) => ({
                label: `Ingresos ${item.year} (histórico)`,
                data: ORDERED_MONTH_KEYS.map(k => item.data[k].income),
                borderColor: comparisonColors[index % comparisonColors.length],
                borderDash: [4, 3],
                fill: false,
                tension: 0.2,
                pointRadius: 2
            })),
            ...(!dashboardHideGoals ? [{ label: 'Meta Ingresos', data: ORDERED_MONTH_KEYS.map(k => monthlyGoals[k].income), borderColor: '#94a3b8', borderDash: [5, 5], fill: false, tension: 0, pointRadius: 0 }] : [])
        ]
    });

    // Gráfico 3: Métricas Adicionales (Horas, NRC, tipos de alumnos)
    const extraMetricsDatasets = [];
    if (dashboardShowHours) extraMetricsDatasets.push({ label: 'Horas-Alumno', data: ORDERED_MONTH_KEYS.map(k => generalData[k].hours), borderColor: '#f59e0b', backgroundColor: 'rgba(245, 158, 11, 0.1)', fill: true, tension: 0.4, pointRadius: 3 });
    if (dashboardShowNRC) extraMetricsDatasets.push({ label: 'Cant. NRC', data: ORDERED_MONTH_KEYS.map(k => generalData[k].nrcCount), borderColor: '#8b5cf6', backgroundColor: 'rgba(139, 92, 246, 0.1)', fill: true, tension: 0.4, pointRadius: 3 });
    if (dashboardShowPatrocinio) extraMetricsDatasets.push({ label: 'Patrocinio', data: ORDERED_MONTH_KEYS.map(k => generalData[k].patrocinio), borderColor: '#ec4899', backgroundColor: 'rgba(225, 29, 72, 0.1)', fill: true, tension: 0.4, pointRadius: 3 });
    if (dashboardShowBeca) extraMetricsDatasets.push({ label: 'Beca', data: ORDERED_MONTH_KEYS.map(k => generalData[k].beca), borderColor: '#14b8a6', backgroundColor: 'rgba(20, 184, 166, 0.1)', fill: true, tension: 0.4, pointRadius: 3 });
    if (dashboardShowPago) extraMetricsDatasets.push({ label: 'Pago', data: ORDERED_MONTH_KEYS.map(k => generalData[k].pago), borderColor: '#f43f5e', backgroundColor: 'rgba(244, 63, 94, 0.1)', fill: true, tension: 0.4, pointRadius: 3 });

    comparisonReports.forEach((item, index) => {
        const color = comparisonColors[index % comparisonColors.length];
        const historicalMetric = (label, metric) => ({
            label: `${label} ${item.year} (histórico)`,
            data: ORDERED_MONTH_KEYS.map(k => item.data[k][metric]),
            borderColor: color,
            borderDash: [4, 3],
            fill: false,
            tension: 0.2,
            pointRadius: 2
        });
        if (dashboardShowHours) extraMetricsDatasets.push(historicalMetric('Horas-Alumno', 'hours'));
        if (dashboardShowNRC) extraMetricsDatasets.push(historicalMetric('Cant. NRC', 'nrcCount'));
        if (dashboardShowPatrocinio) extraMetricsDatasets.push(historicalMetric('Patrocinio', 'patrocinio'));
        if (dashboardShowBeca) extraMetricsDatasets.push(historicalMetric('Beca', 'beca'));
        if (dashboardShowPago) extraMetricsDatasets.push(historicalMetric('Pago', 'pago'));
    });
    
    if (extraMetricsDatasets.length > 0) {
        chartsToCreate.push({
            id: 'chartDynExtra',
            title: 'Métricas Adicionales Activas',
            datasets: extraMetricsDatasets
        });
    }

    // Gráfico 4: Análisis de Ingresos Comparativo e Histórico
    const incomeDatasets = [];
    if (dashboardShowIngresoPatrocinio) incomeDatasets.push({ label: 'Ingreso Patrocinio', data: ORDERED_MONTH_KEYS.map(k => generalData[k].ingresoPatrocinio), borderColor: '#8b5cf6', backgroundColor: 'rgba(139, 92, 246, 0.1)', fill: true, tension: 0.4, pointRadius: 3 });
    if (dashboardShowIngresoPago) incomeDatasets.push({ label: 'Ingreso Pago', data: ORDERED_MONTH_KEYS.map(k => generalData[k].ingresoPago), borderColor: '#f43f5e', backgroundColor: 'rgba(244, 63, 94, 0.1)', fill: true, tension: 0.4, pointRadius: 3 });
    comparisonReports.forEach((item, index) => {
        const color = comparisonColors[index % comparisonColors.length];
        if (dashboardShowIngresoPatrocinio) {
            incomeDatasets.push({
                label: `Ingreso Patrocinio ${item.year} (histórico)`,
                data: ORDERED_MONTH_KEYS.map(k => item.data[k].ingresoPatrocinio),
                borderColor: color,
                borderDash: [4, 3],
                fill: false,
                tension: 0.2,
                pointRadius: 2
            });
        }
        if (dashboardShowIngresoPago) {
            incomeDatasets.push({
                label: `Ingreso Pago ${item.year} (histórico)`,
                data: ORDERED_MONTH_KEYS.map(k => item.data[k].ingresoPago),
                borderColor: color,
                borderDash: [2, 4],
                fill: false,
                tension: 0.2,
                pointRadius: 2
            });
        }
    });
    const historicalYears = getDashboardHistoricalYearsWithData(window.lastDashboardDocs);
    historicalYears.forEach((year, index) => {
        const history = getDashboardHistoricalIncomeSeries(year);
        const color = comparisonColors[index % comparisonColors.length];
        const addHistoricalDataset = (metric, label, borderDash) => {
            if (!dashboardHistoricalSeriesVisibility[metric].has(year)) return;
            incomeDatasets.push({
                label: `${label} ${year}`,
                data: ORDERED_MONTH_KEYS.map(month => history[metric][month]),
                borderColor: color,
                borderDash,
                fill: false,
                tension: 0.2,
                pointRadius: 2
            });
        };
        addHistoricalDataset('pago', 'ING PAG.', [2, 2]);
        addHistoricalDataset('patrocinio', 'ING PATROCINIO', [2, 2]);
        addHistoricalDataset('total', 'TOTAL HIS', [3, 3]);
    });

    if (incomeDatasets.length > 0) {
        // Añadir el ingreso real del año actual seleccionado como base comparativa
        incomeDatasets.unshift({
            label: `Ingreso ${dashboardSelectedYear}`,
            data: ORDERED_MONTH_KEYS.map(k => generalData[k].income),
            borderColor: '#0ea5e9',
            backgroundColor: 'rgba(14, 165, 233, 0.1)',
            fill: true,
            tension: 0.4,
            pointRadius: 3
        });

        chartsToCreate.push({
            id: 'chartDynIncomeDetail',
            title: 'Análisis Detallado y Comparativo de Ingresos',
            datasets: incomeDatasets
        });
    }

    let html = '';
    chartsToCreate.forEach(chartConfig => {
        html += `<div class="report-card" style="height: 350px;"><canvas id="${chartConfig.id}"></canvas></div>`;
    });
    container.innerHTML = html;

    const commonOptions = (title) => ({
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } },
            title: { display: true, text: title, font: { size: 15, weight: 'bold' }, padding: { bottom: 20 }, color: '#1e293b' }
        },
        scales: {
            y: { beginAtZero: true, grid: { color: '#f1f5f9' }, ticks: { font: { size: 10 } } },
            x: { grid: { display: false }, ticks: { font: { size: 10 } } }
        }
    });

    chartsToCreate.forEach(chartConfig => {
        const ctx = document.getElementById(chartConfig.id);
        if (ctx) {
            new Chart(ctx, {
                type: 'line',
                data: { labels, datasets: chartConfig.datasets },
                options: commonOptions(chartConfig.title)
            });
        }
    });
};

window.downloadNRCTableExcel = () => {
    const docs = window.lastDetailedDocs;
    if (!docs || docs.length === 0) {
        alert("No hay datos para exportar.");
        return;
    }

    const currencyFormatter = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' });

    const data = docs.map(d => {
        const totalPart = parseInt(d['#Participantes Real Total'] || 0);
        const beca = parseInt(d['Part_Beca'] || 0);
        const pago = (parseInt(d['Part_Pago_Programa']) || 0) + (parseInt(d['Part_Pago_Curso']) || 0);
        const patrocinio = totalPart - beca - pago;
        const costo = parseFloat(d['Precio Sinfo'] || 0);
        const price20desc = parseFloat(d['Precio Sinfo - 20% Desc.'] || costo * 0.8);
        const price25desc = parseFloat(d['Precio Sinfo - 25% Desc.'] || costo * 0.75);
        const getPagoPrice = option => option === '20_desc' ? price20desc : option === '25_desc' ? price25desc : costo;
        const pagoPrograma = parseInt(d['Part_Pago_Programa'] || 0);
        const pagoCurso = parseInt(d['Part_Pago_Curso'] || 0);
        const ingresoPagante = pagoPrograma * getPagoPrice(d['Part_Pago_Programa_Price_Option'] || 'sinfo')
            + pagoCurso * getPagoPrice(d['Part_Pago_Curso_Price_Option'] || 'sinfo');
        const duracion = parseInt(d['Duracion'] || d['Duración'] || 0);

        let effTotalPart = totalPart, effBeca = beca, effPago = pago, effPatrocinio = patrocinio, effIngreso = patrocinio * costo, effIngresoPagante = ingresoPagante, effHoras = totalPart * duracion;

        if (dashboardGeneralMode === 'adjusted') {
            const state = dashboardCardState[d.EMPRESA || "Sin Empresa"];
            if (state) {
                if (state.noSumStudents || state.noSumNRC) {
                    effTotalPart = 0; effBeca = 0; effPago = 0; effPatrocinio = 0; effHoras = 0;
                    effIngresoPagante = 0;
                }
                if (state.incomeDeduction > 0) {
                    effIngreso *= (100 - state.incomeDeduction) / 100;
                    effIngresoPagante *= (100 - state.incomeDeduction) / 100;
                }
            }
        }

        return {
            "NRC": d.NRC || '--',
            "EMPRESA": d.EMPRESA || "Sin Empresa",
            "Módulo / Curso": d['MODULO-CURSO'] || d['PROGRAMA'] || '--',
            "Inicio": d['Fecha de inicio'] || '--',
            "Duración": duracion,
            "Modalidad": d['MODALIDAD MÓDULO'] || d['MODALIDAD PROGRAMA'] || '--',
            "Costo": costo,
            "Total Part.": effTotalPart,
            "Beca": effBeca,
            "Pago": effPago,
            "Patrocinio": effPatrocinio,
            "Ingreso": effIngreso,
            "Horas Transf.": effHoras,
            "Ingreso pagante": effIngresoPagante
        };
    });

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Detalle NRC");
    XLSX.writeFile(wb, `Detalle_NRC_${dashboardSelectedYear}_Mes_${dashboardSelectedMonth}.xlsx`);
};

window.updateCardState = (companyKey, field, value) => {
    if (!dashboardCardState[companyKey]) dashboardCardState[companyKey] = { noSumStudents: false, noSumNRC: false, incomeDeduction: 0 };
    
    // Convertir a número si es deducción, o booleano si es checkbox
    if (field === 'incomeDeduction') value = parseInt(value);
    
    dashboardCardState[companyKey][field] = value;
    renderDashboard(window.lastDashboardDocs);
};

function renderReportCard(title, data, companyKey = null) {
    // Clonar datos para no afectar el objeto original (importante para no dañar el Resumen General si se reusara)
    let displayData = JSON.parse(JSON.stringify(data));
    let controlsHTML = '';
    const monthlyGoals = getMonthlyGoals(dashboardSelectedYear);
    let totalStudentsDisplay = `<strong>${displayData.total.students}</strong>`;
    const isGeneral = !companyKey;
    const historicalYears = isGeneral ? getDashboardHistoricalYearsWithData(window.lastDashboardDocs) : [];
    const historicalIncomeData = historicalYears.map(year => ({
        year,
        ...getDashboardHistoricalIncomeSeries(year)
    }));
    const historicalSeriesControlsHTML = [
        { metric: 'pago', label: 'ING PAG.' },
        { metric: 'patrocinio', label: 'ING PATROCINIO' },
        { metric: 'total', label: 'TOTAL HIS' }
    ].map(({ metric, label }) => `
        <div style="display:flex; flex-wrap:wrap; justify-content:center; gap:10px; margin-top:5px;">
            ${historicalYears.map(year => `
                <label style="display:flex; align-items:center; gap:6px; font-size:0.8rem; cursor:pointer; color:#64748b;">
                    <input type="checkbox" onchange="toggleDashboardHistoricalSeries('${metric}', '${year}', this.checked)" ${dashboardHistoricalSeriesVisibility[metric].has(year) ? 'checked' : ''}>
                    ${label} ${year}
                </label>
            `).join('')}
        </div>
    `).join('');

    // Lógica específica si es una tarjeta de Empresa (tiene companyKey)
    if (companyKey) {
        // Inicializar estado si no existe
        if (!dashboardCardState[companyKey]) {
            dashboardCardState[companyKey] = { noSumStudents: false, noSumNRC: false, incomeDeduction: 0 };
        }
        const state = dashboardCardState[companyKey];

        // 1. Aplicar Deducción de Ingresos (-82% o -70%)
        if (state.incomeDeduction > 0) {
            const factor = (100 - state.incomeDeduction) / 100;
            for (const monthKey in MESES) {
                displayData[monthKey].income *= factor;
            }
            displayData.total.income *= factor;
        }

        // 2. Aplicar "No sumar total alumnos"
        if (state.noSumStudents) {
            totalStudentsDisplay = `<span style="color:#94a3b8; font-weight:normal;">--</span>`;
        }

        // 3. Generar HTML de los Controles
        controlsHTML = `
            <div style="margin-bottom: 15px; padding: 10px; background: #f1f5f9; border-radius: 8px; font-size: 0.85rem; border: 1px solid #e2e8f0;">
                <div style="margin-bottom: 8px; font-weight: 600; color: #475569;">Filtros de Visualización:</div>
                <label style="display:flex; align-items:center; gap:6px; margin-bottom:8px; cursor:pointer;">
                    <input type="checkbox" onchange="updateCardState('${companyKey}', 'noSumStudents', this.checked)" ${state.noSumStudents ? 'checked' : ''}>
                    No sumar total alumnos
                </label>
                <label style="display:flex; align-items:center; gap:6px; margin-bottom:8px; cursor:pointer;">
                    <input type="checkbox" onchange="updateCardState('${companyKey}', 'noSumNRC', this.checked)" ${state.noSumNRC ? 'checked' : ''}>
                    No sumar total de NRC
                </label>
                <div style="display:flex; align-items:center; gap:8px;">
                    <label>Ingresos:</label>
                    <select onchange="updateCardState('${companyKey}', 'incomeDeduction', this.value)" style="padding: 4px; border-radius: 4px; border: 1px solid #cbd5e1; background:white;">
                        <option value="0" ${state.incomeDeduction === 0 ? 'selected' : ''}>100% (Original)</option>
                        <option value="82" ${state.incomeDeduction === 82 ? 'selected' : ''}>Restar 82% (Queda 18%)</option>
                        <option value="70" ${state.incomeDeduction === 70 ? 'selected' : ''}>Restar 70% (Queda 30%)</option>
                    </select>
                </div>
            </div>
        `;
    } else {
        // Lógica para el Resumen General (Botón de Actualizar)
        const isAdjusted = dashboardGeneralMode === 'adjusted';
        controlsHTML = `
            <div style="margin-bottom: 15px;">
                <button onclick="toggleGeneralDashboardMode()" style="width:100%; padding:10px; background:${isAdjusted ? '#475569' : '#0ea5e9'}; color:white; border:none; border-radius:6px; cursor:pointer; font-weight:600; font-size:0.85rem; display:flex; align-items:center; justify-content:center; gap:8px; transition: background 0.2s;">
                    ${isAdjusted ? '↩️ Restaurar Valores Reales' : '⚡ Actualizar con Filtros Aplicados'}
                </button>
                <button type="button" onclick="generateDynamicCharts()" style="width:100%; margin-top:10px; padding:10px; background:#8b5cf6; color:white; border:none; border-radius:6px; cursor:pointer; font-weight:600; font-size:0.85rem; display:flex; align-items:center; justify-content:center; gap:8px; transition: background 0.2s;">
                    📊 Generar Gráficos de Datos Visibles
                </button>
                ${isAdjusted ? '<div style="margin-top:8px; font-size:0.75rem; color:#ef4444; text-align:center; background:#fef2f2; padding:4px; border-radius:4px; border:1px solid #fecaca;">⚠️ Visualizando proyección ajustada (Ingresos/Alumnos reducidos)</div>' : ''}
                <label style="display:flex; align-items:center; justify-content:center; gap:8px; margin-top:10px; font-size:0.85rem; cursor:pointer; color:#64748b;">
                    <input type="checkbox" onchange="toggleDashboardHours()" ${dashboardShowHours ? 'checked' : ''}>
                    Mostrar columna de Horas-Alumno
                </label>
                <label style="display:flex; align-items:center; justify-content:center; gap:8px; margin-top:5px; font-size:0.85rem; cursor:pointer; color:#64748b;">
                    <input type="checkbox" onchange="toggleDashboardNRC()" ${dashboardShowNRC ? 'checked' : ''}>
                    Mostrar columna de Cant. NRC
                </label>
                <label style="display:flex; align-items:center; justify-content:center; gap:8px; margin-top:5px; font-size:0.85rem; cursor:pointer; color:#64748b;">
                    <input type="checkbox" onchange="toggleDashboardPatrocinio()" ${dashboardShowPatrocinio ? 'checked' : ''}>
                    Mostrar Alumnos Patrocinio
                </label>
                <label style="display:flex; align-items:center; justify-content:center; gap:8px; margin-top:5px; font-size:0.85rem; cursor:pointer; color:#64748b;">
                    <input type="checkbox" onchange="toggleDashboardBeca()" ${dashboardShowBeca ? 'checked' : ''}>
                    Mostrar Alumnos Beca
                </label>
                <label style="display:flex; align-items:center; justify-content:center; gap:8px; margin-top:5px; font-size:0.85rem; cursor:pointer; color:#64748b;">
                    <input type="checkbox" onchange="toggleDashboardPago()" ${dashboardShowPago ? 'checked' : ''}>
                    Mostrar Alumnos Pago
                </label>
                <label style="display:flex; align-items:center; justify-content:center; gap:8px; margin-top:5px; font-size:0.85rem; cursor:pointer; color:#64748b;">
                    <input type="checkbox" onchange="toggleDashboardIngresoPatrocinio()" ${dashboardShowIngresoPatrocinio ? 'checked' : ''}>
                    Mostrar Ingresos Patrocinio
                </label>
                <label style="display:flex; align-items:center; justify-content:center; gap:8px; margin-top:5px; font-size:0.85rem; cursor:pointer; color:#64748b;">
                    <input type="checkbox" onchange="toggleDashboardIngresoPago()" ${dashboardShowIngresoPago ? 'checked' : ''}>
                    Mostrar Ingresos Pago
                </label>
                <label style="display:flex; align-items:center; justify-content:center; gap:8px; margin-top:5px; font-size:0.85rem; cursor:pointer; color:#64748b;">
                    <input type="checkbox" onchange="toggleDashboardGoals()" ${dashboardHideGoals ? 'checked' : ''}>
                    Ocultar Metas, % de avance y ALUMNOS
                </label>
                <div style="margin-top:10px; border-top:1px solid #e2e8f0; padding-top:10px;">
                    <strong style="display:block; text-align:center; color:#475569; font-size:0.8rem;">Comparaciones históricas (manuales y archivadas)</strong>
                    ${historicalYears.length ? historicalSeriesControlsHTML : '<p style="text-align:center; color:#64748b; font-size:0.8rem;">Archiva un año para agregarlo a estas comparaciones.</p>'}
                </div>
            </div>
        `;
    }

    const currencyFormatter = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' });
    const percentFormatter = new Intl.NumberFormat('es-PE', { style: 'percent', minimumFractionDigits: 0 });

    const tableHeader = isGeneral 
        ? `<thead><tr>
            <th>Mes</th>
            <th style="text-align:center; display:${dashboardHideGoals ? 'none' : 'table-cell'};">Alumnos (incl. beca)</th>
            <th style="text-align:center; color:#64748b; display:${dashboardHideGoals ? 'none' : 'table-cell'};">Meta alumnos (Patroc. + Pagantes)</th>
            <th style="text-align:center; display:${dashboardHideGoals ? 'none' : 'table-cell'};">% avance (sin becas)</th>
            <th style="text-align:center; display:${dashboardShowHours ? 'table-cell' : 'none'};">Horas-Alumno</th>
            <th style="text-align:center; display:${dashboardShowNRC ? 'table-cell' : 'none'};">Cant. NRC</th>
            <th style="text-align:center; display:${dashboardShowPatrocinio ? 'table-cell' : 'none'};">Patrocinio</th>
            <th style="text-align:center; display:${dashboardShowBeca ? 'table-cell' : 'none'};">Beca</th>
            <th style="text-align:center; display:${dashboardShowPago ? 'table-cell' : 'none'};">Pago</th>
            <th style="text-align:right; display:${dashboardShowIngresoPatrocinio ? 'table-cell' : 'none'};">Ing. Patrocinio</th>
            <th style="text-align:right; display:${dashboardShowIngresoPago ? 'table-cell' : 'none'};">Ing. Pago</th>
            ${historicalIncomeData.map(history => `
                <th style="text-align:right; display:${dashboardHistoricalSeriesVisibility.pago.has(history.year) ? 'table-cell' : 'none'};">ING PAG. ${history.year}</th>
                <th style="text-align:right; display:${dashboardHistoricalSeriesVisibility.patrocinio.has(history.year) ? 'table-cell' : 'none'};">ING PATROCINIO ${history.year}</th>
                <th style="text-align:right; display:${dashboardHistoricalSeriesVisibility.total.has(history.year) ? 'table-cell' : 'none'};">TOTAL HIS ${history.year}</th>
            `).join('')}
            <th style="text-align:right;">Ingresos</th>
            <th style="text-align:right; color:#64748b; display:${dashboardHideGoals ? 'none' : 'table-cell'};">Meta ingresos (Patroc. + Pagantes)</th>
            <th style="text-align:center; display:${dashboardHideGoals ? 'none' : 'table-cell'};">%</th>
          </tr></thead>`
        : `<thead><tr><th>Mes</th><th style="text-align:center;"># Alumnos</th><th style="text-align:right;">Ingresos</th></tr></thead>`;
    
    const monthsToDisplay = dashboardSelectedMonth === 'all' 
        ? ORDERED_MONTH_KEYS 
        : [dashboardSelectedMonth];

    const tableRows = monthsToDisplay.map(monthKey => {
        const monthData = displayData[monthKey];
        if (isGeneral) {
            const meta = monthlyGoals[monthKey];
            const studentsForGoals = monthData.patrocinio + monthData.pago;
            const pAlumnos = meta.students > 0 ? (studentsForGoals / meta.students) : 0;
            const pIngresos = meta.income > 0 ? (monthData.income / meta.income) : 0;
            const pStudentsPatrocinio = meta.studentsPatrocinio > 0 ? monthData.patrocinio / meta.studentsPatrocinio : 0;
            const pStudentsPagantes = meta.studentsPagantes > 0 ? monthData.pago / meta.studentsPagantes : 0;
            const pIncomePatrocinio = meta.incomePatrocinio > 0 ? monthData.ingresoPatrocinio / meta.incomePatrocinio : 0;
            const pIncomePagantes = meta.incomePagantes > 0 ? monthData.ingresoPago / meta.incomePagantes : 0;
            return `
                <tr>
                    <td>${MESES[monthKey]}</td>
                    <td style="text-align:center; display:${dashboardHideGoals ? 'none' : 'table-cell'};">${monthData.students}</td>
                    <td style="text-align:center; color:#64748b; font-size:0.75rem; display:${dashboardHideGoals ? 'none' : 'table-cell'};">
                        <strong>${meta.students}</strong>
                        <small style="display:block;">Patroc. ${monthData.patrocinio}/${meta.studentsPatrocinio} (${percentFormatter.format(pStudentsPatrocinio)})</small>
                        <small style="display:block;">Pagantes ${monthData.pago}/${meta.studentsPagantes} (${percentFormatter.format(pStudentsPagantes)})</small>
                    </td>
                    <td style="text-align:center; font-weight:bold; color:${pAlumnos >= 1 ? '#10b981' : '#f59e0b'}; display:${dashboardHideGoals ? 'none' : 'table-cell'};">${percentFormatter.format(pAlumnos)}</td>
                    <td style="text-align:center; display:${dashboardShowHours ? 'table-cell' : 'none'};">${monthData.hours.toLocaleString()}</td>
                    <td style="text-align:center; display:${dashboardShowNRC ? 'table-cell' : 'none'};">${monthData.nrcCount}</td>
                    <td style="text-align:center; display:${dashboardShowPatrocinio ? 'table-cell' : 'none'};">${monthData.patrocinio}</td>
                    <td style="text-align:center; display:${dashboardShowBeca ? 'table-cell' : 'none'};">${monthData.beca}</td>
                    <td style="text-align:center; display:${dashboardShowPago ? 'table-cell' : 'none'};">${monthData.pago}</td>
                    <td style="text-align:right; display:${dashboardShowIngresoPatrocinio ? 'table-cell' : 'none'};">${currencyFormatter.format(monthData.ingresoPatrocinio)}</td>
                    <td style="text-align:right; display:${dashboardShowIngresoPago ? 'table-cell' : 'none'};">${currencyFormatter.format(monthData.ingresoPago)}</td>
                    ${historicalIncomeData.map(history => `
                        <td style="text-align:right; display:${dashboardHistoricalSeriesVisibility.pago.has(history.year) ? 'table-cell' : 'none'}; color:#64748b;">${currencyFormatter.format(history.pago[monthKey])}</td>
                        <td style="text-align:right; display:${dashboardHistoricalSeriesVisibility.patrocinio.has(history.year) ? 'table-cell' : 'none'}; color:#64748b;">${currencyFormatter.format(history.patrocinio[monthKey])}</td>
                        <td style="text-align:right; display:${dashboardHistoricalSeriesVisibility.total.has(history.year) ? 'table-cell' : 'none'}; color:#475569; font-weight:bold;">${currencyFormatter.format(history.total[monthKey])}</td>
                    `).join('')}
                    <td style="text-align:right;">${currencyFormatter.format(monthData.income)}</td>
                    <td style="text-align:right; color:#64748b; font-size:0.75rem; display:${dashboardHideGoals ? 'none' : 'table-cell'};">
                        <strong>${currencyFormatter.format(meta.income)}</strong>
                        <small style="display:block;">Patroc. ${currencyFormatter.format(monthData.ingresoPatrocinio)}/${currencyFormatter.format(meta.incomePatrocinio)} (${percentFormatter.format(pIncomePatrocinio)})</small>
                        <small style="display:block;">Pagantes ${currencyFormatter.format(monthData.ingresoPago)}/${currencyFormatter.format(meta.incomePagantes)} (${percentFormatter.format(pIncomePagantes)})</small>
                    </td>
                    <td style="text-align:center; font-weight:bold; color:${pIngresos >= 1 ? '#10b981' : '#f59e0b'}; display:${dashboardHideGoals ? 'none' : 'table-cell'};">${percentFormatter.format(pIngresos)}</td>
                </tr>
            `;
        } else {
            return `
                <tr>
                    <td>${MESES[monthKey]}</td>
                    <td style="text-align:center;">${monthData.students}</td>
                    <td style="text-align:right;">${currencyFormatter.format(monthData.income)}</td>
                </tr>
            `;
        }
    }).join('');

    let footerHTML = '';
    if (isGeneral) {
        const totalMetaStudentsPatrocinio = monthsToDisplay.reduce((total, monthKey) => total + monthlyGoals[monthKey].studentsPatrocinio, 0);
        const totalMetaStudentsPagantes = monthsToDisplay.reduce((total, monthKey) => total + monthlyGoals[monthKey].studentsPagantes, 0);
        const totalMetaIncomePatrocinio = monthsToDisplay.reduce((total, monthKey) => total + monthlyGoals[monthKey].incomePatrocinio, 0);
        const totalMetaIncomePagantes = monthsToDisplay.reduce((total, monthKey) => total + monthlyGoals[monthKey].incomePagantes, 0);
        const totalMetaStudents = totalMetaStudentsPatrocinio + totalMetaStudentsPagantes;
        const totalMetaIncome = totalMetaIncomePatrocinio + totalMetaIncomePagantes;
        const totalActualStudentsForGoals = displayData.total.patrocinio + displayData.total.pago;
        const totalPAlumnos = totalMetaStudents > 0 ? totalActualStudentsForGoals / totalMetaStudents : 0;
        const totalPIngresos = totalMetaIncome > 0 ? displayData.total.income / totalMetaIncome : 0;

        footerHTML = `<tfoot><tr>
            <td><strong>Total</strong></td>
            <td style="text-align:center; display:${dashboardHideGoals ? 'none' : 'table-cell'};"><strong>${displayData.total.students}</strong></td>
            <td style="text-align:center; display:${dashboardHideGoals ? 'none' : 'table-cell'};">
                <strong>${totalMetaStudents}</strong>
                <small style="display:block;">Patroc. ${displayData.total.patrocinio}/${totalMetaStudentsPatrocinio}</small>
                <small style="display:block;">Pagantes ${displayData.total.pago}/${totalMetaStudentsPagantes}</small>
            </td>
            <td style="text-align:center; display:${dashboardHideGoals ? 'none' : 'table-cell'};"><strong>${percentFormatter.format(totalPAlumnos)}</strong></td>
            <td style="text-align:center; display:${dashboardShowHours ? 'table-cell' : 'none'};"><strong>${displayData.total.hours.toLocaleString()}</strong></td>
            <td style="text-align:center; display:${dashboardShowNRC ? 'table-cell' : 'none'};"><strong>${displayData.total.nrcCount}</strong></td>
            <td style="text-align:center; display:${dashboardShowPatrocinio ? 'table-cell' : 'none'};"><strong>${displayData.total.patrocinio}</strong></td>
            <td style="text-align:center; display:${dashboardShowBeca ? 'table-cell' : 'none'};"><strong>${displayData.total.beca}</strong></td>
            <td style="text-align:center; display:${dashboardShowPago ? 'table-cell' : 'none'};"><strong>${displayData.total.pago}</strong></td>
            <td style="text-align:right; display:${dashboardShowIngresoPatrocinio ? 'table-cell' : 'none'};"><strong>${currencyFormatter.format(displayData.total.ingresoPatrocinio)}</strong></td>
            <td style="text-align:right; display:${dashboardShowIngresoPago ? 'table-cell' : 'none'};"><strong>${currencyFormatter.format(displayData.total.ingresoPago)}</strong></td>
            ${historicalIncomeData.map(history => {
                const paidTotal = monthsToDisplay.reduce((total, month) => total + history.pago[month], 0);
                const sponsoredTotal = monthsToDisplay.reduce((total, month) => total + history.patrocinio[month], 0);
                const allIncomeTotal = monthsToDisplay.reduce((total, month) => total + history.total[month], 0);
                return `
                    <td style="text-align:right; display:${dashboardHistoricalSeriesVisibility.pago.has(history.year) ? 'table-cell' : 'none'}; color:#64748b;"><strong>${currencyFormatter.format(paidTotal)}</strong></td>
                    <td style="text-align:right; display:${dashboardHistoricalSeriesVisibility.patrocinio.has(history.year) ? 'table-cell' : 'none'}; color:#64748b;"><strong>${currencyFormatter.format(sponsoredTotal)}</strong></td>
                    <td style="text-align:right; display:${dashboardHistoricalSeriesVisibility.total.has(history.year) ? 'table-cell' : 'none'}; color:#475569;"><strong>${currencyFormatter.format(allIncomeTotal)}</strong></td>
                `;
            }).join('')}
            <td style="text-align:right;"><strong>${currencyFormatter.format(displayData.total.income)}</strong></td>
            <td style="text-align:right; display:${dashboardHideGoals ? 'none' : 'table-cell'};">
                <strong>${currencyFormatter.format(totalMetaIncome)}</strong>
                <small style="display:block;">Patroc. ${currencyFormatter.format(displayData.total.ingresoPatrocinio)}/${currencyFormatter.format(totalMetaIncomePatrocinio)}</small>
                <small style="display:block;">Pagantes ${currencyFormatter.format(displayData.total.ingresoPago)}/${currencyFormatter.format(totalMetaIncomePagantes)}</small>
            </td>
            <td style="text-align:center; display:${dashboardHideGoals ? 'none' : 'table-cell'};"><strong>${percentFormatter.format(totalPIngresos)}</strong></td>
        </tr></tfoot>`;
    } else {
        footerHTML = `<tfoot><tr><td><strong>Total</strong></td><td style="text-align:center;">${totalStudentsDisplay}</td><td style="text-align:right;"><strong>${currencyFormatter.format(displayData.total.income)}</strong></td></tr></tfoot>`;
    }

    return `
        <div class="report-card">
            <h3>${title}</h3>
            ${controlsHTML}
            <table class="report-table">
                ${tableHeader}
                <tbody>${tableRows}</tbody>
                ${footerHTML}
            </table>
        </div>
    `;
}

function renderDetailedNRCTable(docs) {
    const currencyFormatter = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' });
    
    let totalPartSum = 0;
    let becaSum = 0;
    let pagoSum = 0;
    let ingresoSum = 0;
    let ingresoPagoSum = 0;
    let horasTransfSum = 0;
    let patrocinioSum = 0;

    // Ordenar por fecha de inicio ascendente (de la más próxima a la más lejana)
    const sortedDocs = [...docs].sort((a, b) => (a['Fecha de inicio'] || "").localeCompare(b['Fecha de inicio'] || ""));
    window.lastDetailedDocs = sortedDocs;

    // --- CÁLCULO DE TOTALES SOBRE TODOS LOS DOCUMENTOS ---
    sortedDocs.forEach(d => {
        const priceSinfo = parseFloat(d['Precio Sinfo'] || 0);
        const totalPart = parseInt(d['#Participantes Real Total'] || 0);
        const beca = parseInt(d['Part_Beca'] || 0);

        const pagoPrograma = parseInt(d['Part_Pago_Programa'] || 0);
        const pagoCurso = parseInt(d['Part_Pago_Curso'] || 0);
        const pago = pagoPrograma + pagoCurso;

        const optionPagoPrograma = d['Part_Pago_Programa_Price_Option'] || 'sinfo';
        const optionPagoCurso = d['Part_Pago_Curso_Price_Option'] || 'sinfo';

        const price20desc = parseFloat(d["Precio Sinfo - 20% Desc."] || (priceSinfo * 0.8));
        const price25desc = parseFloat(d["Precio Sinfo - 25% Desc."] || (priceSinfo * 0.75));

        let priceForPagoPrograma = priceSinfo;
        if (optionPagoPrograma === '20_desc') priceForPagoPrograma = price20desc;
        else if (optionPagoPrograma === '25_desc') priceForPagoPrograma = price25desc;

        let priceForPagoCurso = priceSinfo;
        if (optionPagoCurso === '20_desc') priceForPagoCurso = price20desc;
        else if (optionPagoCurso === '25_desc') priceForPagoCurso = price25desc;

        const ingresoPago = (pagoPrograma * priceForPagoPrograma) + (pagoCurso * priceForPagoCurso);
        const patrocinio = totalPart - beca - pago;
        const ingresoPatrocinio = patrocinio * priceSinfo;
        const duracion = parseInt(d['Duracion'] || d['Duración'] || 0);
        const horasTransf = totalPart * duracion;

        let effTotalPart = totalPart;
        let effBeca = beca;
        let effPago = pago;
        let effPatrocinio = patrocinio;
        let effIngresoPatrocinio = ingresoPatrocinio;
        let effIngresoPago = ingresoPago;
        let effHorasTransf = horasTransf;

        if (dashboardGeneralMode === 'adjusted') {
            const state = dashboardCardState[d.EMPRESA || "Sin Empresa"];
            if (state) {
                if (state.noSumStudents || state.noSumNRC) {
                    effTotalPart = 0; effBeca = 0; effPago = 0; effPatrocinio = 0; effHorasTransf = 0;
                }
                if (state.incomeDeduction > 0) {
                    const factor = (100 - state.incomeDeduction) / 100;
                    effIngresoPatrocinio *= factor;
                    effIngresoPago *= factor;
                }
            }
        }
        totalPartSum += effTotalPart;
        becaSum += effBeca;
        pagoSum += effPago;
        ingresoSum += effIngresoPatrocinio;
        ingresoPagoSum += effIngresoPago;
        horasTransfSum += effHorasTransf;
        patrocinioSum += effPatrocinio;
    });

    // --- RENDERIZADO DE FILAS (VISIBLES) ---
    const docsToShow = dashboardShowAllNRCs ? sortedDocs : sortedDocs.slice(0, 10);

    const rows = docsToShow.map(d => {
        const nrc = d.NRC || '--';
        const nombre = d['MODULO-CURSO'] || d['PROGRAMA'] || '--';
        const inicio = d['Fecha de inicio'] || '--';
        const duracion = parseInt(d['Duracion'] || d['Duración'] || 0);
        const modalidad = d['MODALIDAD MÓDULO'] || d['MODALIDAD PROGRAMA'] || '--';
        const costo = parseFloat(d['Precio Sinfo'] || 0);
        const totalPart = parseInt(d['#Participantes Real Total'] || 0);
        const beca = parseInt(d['Part_Beca'] || 0);
        const pago = (parseInt(d['Part_Pago_Programa']) || 0) + (parseInt(d['Part_Pago_Curso']) || 0);
        const patrocinio = totalPart - beca - pago;
        const ingresoPatrocinio = patrocinio * costo;
        const horasTransf = totalPart * duracion;

        // Aplicar ajustes para la fila individual
        let effTotalPart = totalPart, effBeca = beca, effPago = pago, effPatrocinio = patrocinio, effIngresoPatrocinio = ingresoPatrocinio, effHorasTransf = horasTransf;
        if (dashboardGeneralMode === 'adjusted') {
            const state = dashboardCardState[d.EMPRESA || "Sin Empresa"];
            if (state) {
                if (state.noSumStudents || state.noSumNRC) {
                    effTotalPart = 0; effBeca = 0; effPago = 0; effPatrocinio = 0; effHorasTransf = 0;
                }
                if (state.incomeDeduction > 0) {
                    const factor = (100 - state.incomeDeduction) / 100;
                    effIngresoPatrocinio *= factor;
                }
            }
        }

        return `
            <tr>
                <td>${nrc}</td>
                <td>${nombre}</td>
                <td>${inicio}</td>
                <td style="text-align:center;">${duracion}</td>
                <td>${modalidad}</td>
                <td style="text-align:right;">${currencyFormatter.format(costo)}</td>
                <td style="text-align:center;">${effTotalPart}</td>
                <td style="text-align:center;">${effBeca}</td>
                <td style="text-align:center;">${effPago}</td>
                <td style="text-align:center;">${effPatrocinio}</td>
                <td style="text-align:right;">${currencyFormatter.format(effIngresoPatrocinio)}</td>
                <td style="text-align:center;">${effHorasTransf.toLocaleString()}</td>
            </tr>
        `;
    }).join('');

    // Actualizar campos ocultos con los totales calculados de la grilla detallada
    const hPatrocinio = document.getElementById('hiddenTotalPatrocinio');
    const hBeca = document.getElementById('hiddenTotalBeca');
    const hPago = document.getElementById('hiddenTotalPago');
    const hIngPatrocinio = document.getElementById('hiddenTotalIngresoPatrocinio');
    const hIngPago = document.getElementById('hiddenTotalIngresoPago');
    
    if (hPatrocinio) hPatrocinio.value = patrocinioSum;
    if (hBeca) hBeca.value = becaSum;
    if (hPago) hPago.value = pagoSum;
    if (hIngPatrocinio) hIngPatrocinio.value = ingresoSum;
    if (hIngPago) hIngPago.value = ingresoPagoSum;

    const footerHTML = docs.length > 0 ? `
        <tfoot>
            <tr style="font-weight: bold; background: #f1f5f9;">
                <td colspan="6" style="text-align:right;">TOTALES:</td>
                <td style="text-align:center;">${totalPartSum}</td>
                <td style="text-align:center;">${becaSum}</td>
                <td style="text-align:center;">${pagoSum}</td>
                <td style="text-align:center;">${patrocinioSum}</td>
                <td style="text-align:right;">${currencyFormatter.format(ingresoSum)}</td>
                <td style="text-align:center;">${horasTransfSum.toLocaleString()}</td>
            </tr>
        </tfoot>
    ` : '';

    // --- BOTÓN VER MÁS ---
    let seeMoreButtonHTML = '';
    if (sortedDocs.length > 10) {
        const buttonText = dashboardShowAllNRCs ? 'Ver Menos' : `Ver los ${sortedDocs.length - 10} restantes...`;
        seeMoreButtonHTML = `
            <div style="text-align: center; padding: 15px 0 5px 0;">
                <button onclick="toggleShowAllNRCs()" class="btn-secondary" style="font-size:0.8rem; padding:8px 20px;">${buttonText}</button>
            </div>
        `;
    }

    return `
        <div class="report-card" id="detailedNRCTableContainer" style="grid-column: 1 / -1; overflow-x: auto; background: white;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; border-bottom:1px solid var(--border-color); padding-bottom:0.5rem;">
                <h3 style="margin:0; border:none;">Detalle de NRCs Ejecutadas</h3>
                <div style="display:flex; gap:8px;">
                    <button onclick="downloadNRCTableExcel()" class="btn-primary" style="font-size:0.75rem; padding:5px 12px; background:#10b981;">📊 Descargar Excel</button>
                    <button onclick="downloadNRCTableImage()" class="btn-primary btn-capture" style="font-size:0.75rem; padding:5px 12px; background:#6366f1;">📸 Descargar Captura</button>
                </div>
            </div>
            <table class="report-table" style="min-width: 1100px;">
                <thead>
                    <tr>
                        <th>NRC</th>
                        <th>Módulo / Curso</th>
                        <th>Inicio</th>
                        <th style="text-align:center;">Dur.</th>
                        <th>Modalidad</th>
                        <th style="text-align:right;">Costo</th>
                        <th style="text-align:center;">Total Part.</th>
                        <th style="text-align:center;">Beca</th>
                        <th style="text-align:center;">Pago</th>
                        <th style="text-align:center;">Patrocinio</th>
                        <th style="text-align:right;">Ingreso</th>
                        <th style="text-align:center;">Hrs Transf.</th>
                    </tr>
                </thead>
                <tbody>
                    ${rows || '<tr><td colspan="12" style="text-align:center;">No hay datos para los filtros seleccionados</td></tr>'}
                </tbody>
                ${footerHTML}
            </table>
            ${seeMoreButtonHTML}
        </div>
    `;
}

// 8. LISTADO

// Función para actualizar la fecha fin automáticamente cuando se edita la fecha de inicio en la tabla
function actualizarFechaFinEnTabla(moduloId) {
    console.log(`[FECHA FIN] Actualizando fecha fin para módulo: ${moduloId}`);
    
    const inputFechaInicio = document.querySelector(`input[data-modulo-id="${moduloId}"].fecha-modulo-inicio`);
    const inputFechaFin = document.querySelector(`input[data-modulo-id="${moduloId}"].fecha-modulo-fin`);
    
    if (!inputFechaInicio || !inputFechaFin) {
        console.warn(`[FECHA FIN] No se encontraron los inputs para módulo: ${moduloId}`);
        return;
    }
    
    // Obtener los datos del módulo desde Firebase para calcular la fecha fin
    getDoc(doc(db, "programaciones", moduloId)).then(snap => {
        if (!snap.exists()) {
            console.warn(`[FECHA FIN] No existe el módulo en Firebase: ${moduloId}`);
            return;
        }
        
        const modulo = snap.data();
        const nuevaFechaInicio = inputFechaInicio.value;
        
        console.log(`[FECHA FIN] Fecha inicio nueva: ${nuevaFechaInicio}`);
        
        if (!nuevaFechaInicio) {
            console.warn(`[FECHA FIN] Fecha de inicio vacía`);
            return;
        }
        
        // Actualizar la fecha de inicio en el objeto del módulo
        modulo["Fecha de inicio"] = nuevaFechaInicio;
        
        // Calcular la nueva fecha fin
        const nuevaFechaFin = calcularFechaFinModulo(modulo);
        
        console.log(`[FECHA FIN] Fecha fin calculada: ${nuevaFechaFin}`);
        
        // Actualizar el campo en la tabla
        inputFechaFin.value = nuevaFechaFin;
        
    }).catch(err => {
        console.error(`[FECHA FIN] Error al obtener datos: `, err);
    });
}

function loadAdminTable() {

    const tbody = document.getElementById('adminTableBody');

    if (!tbody) return;

    onSnapshot(query(colRef, orderBy("timestamp", "desc")), (snap) => {

        tbody.innerHTML = '';

        const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));

        // Renderizar el dashboard con los datos actualizados
        renderDashboard(docs);

        // Poblar el selector de docentes para cruces de horario

        const conflictSel = document.getElementById('conflictDocenteSelector');

        if (conflictSel) {
            const allTeachersSet = new Set(teacherNames);
            docs.forEach(d => {
                if (d.Docente) {
                    // Asegurarse de que los docentes nuevos también se añadan a la lista
                    // para que puedan ser seleccionados en el filtro de cruce de horarios
                    d.Docente.split(',').map(s => s.trim()).forEach(s => {
                        if (s) allTeachersSet.add(s);
                    });
                }
            });
            const dynamicTeachers = Array.from(allTeachersSet).sort();
            
            conflictSel.innerHTML = '<option value="">Seleccione un docente...</option>' + 
            dynamicTeachers.map(d => `<option value="${d}">${d}</option>`).join('');
            conflictSel.onchange = (e) => checkTeacherConflicts(e.target.value);
        }

        updateAllTeacherDropdowns(); // Ensure it's always up-to-date

        // Separar cursos y módulos

        const modules = docs.filter(d => d.TIPO === "MÓDULO");

        const courses = docs.filter(d => d.TIPO !== "MÓDULO");



        // Agrupar módulos por programa

        const progMap = {};

        modules.forEach(m => {

            const prog = m.PROGRAMA || 'Sin Programa';

            if (!progMap[prog]) progMap[prog] = [];

            progMap[prog].push(m);

        });



        // Renderizar programas

        Object.keys(progMap).sort().forEach(progName => {

            const progId = progName.replace(/\s+/g, '-').replace(/[^a-z0-9\-_]/gi, '').toLowerCase();

           

            progMap[progName].sort((a, b) => (parseInt(a["Modulo Orden"]) || 0) - (parseInt(b["Modulo Orden"]) || 0));



            const trProg = document.createElement('tr');

            trProg.className = 'prog-master-row';

            trProg.innerHTML = `

                <td style="padding:12px;">-</td>

                <td style="padding:12px;">

                    <button class="expand-btn" data-prog="${progId}" aria-expanded="false">▸</button>

                    <b>${progName}</b>

                    <small style="color:var(--text-muted);">(${progMap[progName].length} módulos)</small>

                </td>

                <td style="padding:12px;">-</td>

                <td class="actions-col" style="text-align:center; padding:12px;">

                    <button class="action-button" onclick="toggleProgram('${progId}')">Ver</button>

                    <button class="action-button" onclick="cloneRecord(null, '${progName}')" style="background:#f59e0b; color:white; margin-left:5px;">Clonar Prog.</button>

                    <button class="action-button" onclick="prepareEditPrograma('${progName}')" style="background:#0ea5e9; color:white; margin-left:5px;">Editar Prog.</button>

                    <button class="action-button delete" onclick="deleteProgram('${progName}')" style="background:#ef4444; color:white; margin-left:5px;">Eliminar</button>

                </td>

            `;

            tbody.appendChild(trProg);



            const expandBtnLocal = trProg.querySelector('.expand-btn');

            if (expandBtnLocal) {

                expandBtnLocal.onclick = () => {

                    const progIdBtn = expandBtnLocal.getAttribute('data-prog');

                    const expanded = expandBtnLocal.getAttribute('aria-expanded') === 'true';

                    expandBtnLocal.setAttribute('aria-expanded', expanded ? 'false' : 'true');

                    expandBtnLocal.textContent = expanded ? '▸' : '▾';

                    document.querySelectorAll(`.prog-child-${progIdBtn}`).forEach(r => r.classList.toggle('hidden-row'));

                };

            }



            progMap[progName].forEach(m => {

                const tr = document.createElement('tr');

                tr.className = `child-row-style prog-child-${progId} hidden-row`;

                const nombreModulo = m["Modulo Orden"] ? `[Mód. ${m["Modulo Orden"]}] ${m["MODULO-CURSO"]}` : m["MODULO-CURSO"];



                // Crear inputs editables para fechas

                const fechaInicio = m["Fecha de inicio"] || '';

                const fechaFin = m["Fecha de fin"] || '';



                tr.innerHTML = `

                    <td style="padding:12px;">${m.NRC || '--'}</td>

                    <td style="padding:12px; padding-left: 30px;">

                        <div style="margin-bottom: 8px;"><strong>${nombreModulo}</strong></div>

                        <div style="display: flex; gap: 10px; font-size: 0.9rem;">

                            <div>

                                <label style="color: #64748b; font-size: 0.85rem;">Inicio:</label>

                                <input type="date" class="fecha-modulo-inicio" data-modulo-id="${m.id}" value="${fechaInicio}" style="padding: 4px 8px; border: 1px solid #e2e8f0; border-radius: 4px; width: 120px;">

                            </div>

                            <div>

                                <label style="color: #64748b; font-size: 0.85rem;">Fin:</label>

                                <input type="date" class="fecha-modulo-fin" data-modulo-id="${m.id}" value="${fechaFin}" style="padding: 4px 8px; border: 1px solid #e2e8f0; border-radius: 4px; width: 120px;">

                            </div>

                        </div>

                    </td>

                    <td style="padding:12px; text-align: center; vertical-align: middle;">

                        <div class="actions-col" style="text-align:center; padding:0;">

                            <button class="action-button" onclick="actualizarCascadaDesdeModulo('${m.id}', '${progName}')" title="Actualizar fechas en cascada desde este módulo" style="background:#10b981; color:white; margin-right:5px;">⬇️ Cascada</button>

                            <button class="action-button" onclick="actualizarHorarioCascada('${m.id}', '${progName}')" title="Copiar horario, días y modalidad a módulos siguientes" style="background:#8b5cf6; color:white; margin-right:5px;">🕐 Horario</button>

                            <button class="action-button" onclick="actualizarCampoModuloCascada('${m.id}', 'Docente')" title="Copiar los docentes a este módulo y los siguientes" style="background:#0f766e; color:white; margin-right:5px;">👤 Docentes</button>

                            <button class="action-button" onclick="actualizarCampoModuloCascada('${m.id}', 'NRC Semilla')" title="Copiar NRC Semilla a este módulo y los siguientes" style="background:#d97706; color:white; margin-right:5px;">🌱 Semilla</button>

                            <button class="action-button" onclick="actualizarCampoModuloCascada('${m.id}', 'NRC')" title="Copiar el mismo NRC a este módulo y los siguientes" style="background:#2563eb; color:white; margin-right:5px;">🔢 NRC</button>

                            <button class="action-button" onclick="actualizarCampoModuloCascada('${m.id}', '#Participantes Objetivo')" title="Copiar participantes objetivo a este módulo y los siguientes" style="background:#0891b2; color:white; margin-right:5px;">👥 Objetivo</button>

                            <button class="action-button" onclick="inicializarParticipantesCascada('${m.id}')" title="Poner a 0 los campos de participantes de este módulo y los siguientes" style="background:#dc2626; color:white; margin-right:5px;">0 Part.</button>

                            <button class="action-button" onclick="cloneRecord('${m.id}')" title="Clonar Módulo">📋</button>

                            <button class="action-button" onclick="prepareEdit('${m.id}')">✏️</button>

                            <button class="action-button delete" onclick="deleteRecord('${m.id}')">🗑️</button>

                        </div>

                    </td>

                `;

                tbody.appendChild(tr);



                // Agregar evento para actualizar fechas al cambiar

                const inputFechaInicio = tr.querySelector('.fecha-modulo-inicio');

                if (inputFechaInicio) {

                    inputFechaInicio.addEventListener('change', () => {

                        actualizarFechasModuloDesdeTabla(m.id, inputFechaInicio.value, progName);

                    });

                }

            });

        });



        // Renderizar cursos sueltos

        courses.forEach(c => {

            const tr = document.createElement('tr');

            const fechaInicio = c["Fecha de inicio"] || '';

            const fechaFin = c["Fecha de fin"] || '';

           

            tr.innerHTML = `

                <td style="padding:12px;">${c.NRC || '--'}</td>

                <td style="padding:12px;">

                    <div style="margin-bottom: 8px;"><strong>[CUR] ${c.PROGRAMA || c["MODULO-CURSO"]}</strong></div>

                    <div style="display: flex; gap: 10px; font-size: 0.9rem;">

                        <div>

                            <label style="color: #64748b; font-size: 0.85rem;">Inicio:</label>

                            <input type="date" class="fecha-modulo-inicio" data-modulo-id="${c.id}" value="${fechaInicio}" style="padding: 4px 8px; border: 1px solid #e2e8f0; border-radius: 4px; width: 120px;">

                        </div>

                        <div>

                            <label style="color: #64748b; font-size: 0.85rem;">Fin:</label>

                            <input type="date" class="fecha-modulo-fin" data-modulo-id="${c.id}" value="${fechaFin}" style="padding: 4px 8px; border: 1px solid #e2e8f0; border-radius: 4px; width: 120px;">

                        </div>

                    </div>

                </td>

                <td style="padding:12px; text-align: center; vertical-align: middle;">

                    <div class="actions-col" style="text-align:center; padding:0;">

                        <button class="action-button" onclick="cloneRecord('${c.id}')" title="Clonar Curso">📋</button>

                        <button class="action-button" onclick="prepareEdit('${c.id}')">✏️</button>

                        <button class="action-button delete" onclick="deleteRecord('${c.id}')">🗑️</button>

                    </div>

                </td>

                </td>

            `;

            tbody.appendChild(tr);

        });

    });
}

// Listener global con delegación de eventos para los campos de fecha en la tabla
const actualizarFechaFinHandler = (e) => {
    if (e.target.classList.contains('fecha-modulo-inicio')) {
        const moduloId = e.target.getAttribute('data-modulo-id');
        if (moduloId) {
            console.log(`[EVENT] Evento disparado en fecha-modulo-inicio: ${e.type}`);
            actualizarFechaFinEnTabla(moduloId);
        }
    }
};

// Escuchar múltiples eventos para asegurar compatibilidad con diferentes navegadores y date pickers
document.addEventListener('change', actualizarFechaFinHandler);
document.addEventListener('input', actualizarFechaFinHandler);
document.addEventListener('blur', actualizarFechaFinHandler, true); // Capture phase

function updateAllTeacherDropdowns() {
    const datalist = document.getElementById('list_docentes');
    if (datalist) {
        datalist.innerHTML = teacherNames.map(d => `<option value="${d}">`).join('');
    }

    const conflictSel = document.getElementById('conflictDocenteSelector');
    if (conflictSel) {
        const currentVal = conflictSel.value;
        const allTeachersSet = new Set(teacherNames);
        (window.lastDashboardDocs || []).forEach(d => {
            if (d.Docente) d.Docente.split(',').map(s => s.trim()).forEach(s => { if (s) allTeachersSet.add(s); });
        });
        const dynamicTeachers = Array.from(allTeachersSet).sort();

        conflictSel.innerHTML = '<option value="">Seleccione un docente...</option>' + 
        dynamicTeachers.map(d => `<option value="${d}">${d}</option>`).join('');
        if (dynamicTeachers.includes(currentVal)) conflictSel.value = currentVal;
    }
}

window.toggleProgram = (progId) => {

    try {

        const rows = Array.from(document.querySelectorAll(`.prog-child-${progId}`));

        // Si no hay filas, no hacemos nada

        if (rows.length === 0) return;



        // Determinamos si actualmente están ocultas (si al menos una lo está)

        const anyHidden = rows.some(r => r.classList.contains('hidden-row'));



        // Aplicamos la acción: mostrar si estaban ocultas, ocultar si estaban visibles

        rows.forEach(r => {

            if (anyHidden) r.classList.remove('hidden-row');

            else r.classList.add('hidden-row');

        });



        // Sincronizamos el botón de expandir para reflejar el estado

        const masterBtn = document.querySelector(`.prog-master-row .expand-btn[data-prog="${progId}"]`);

        if (masterBtn) {

            masterBtn.setAttribute('aria-expanded', anyHidden ? 'true' : 'false');

            masterBtn.textContent = anyHidden ? '▾' : '▸';

        }

    } catch (err) {

        console.error('toggleProgram error:', err);

    }

};



window.deleteRecord = async (id) => { if (confirm("¿Eliminar?")) await deleteDoc(doc(db, "programaciones", id)); };



window.deleteProgram = async (nombrePrograma) => {

    if (!confirm(`¿Deseas ELIMINAR el programa completo "${nombrePrograma}" y todos sus módulos? Esta acción no se puede deshacer.`)) return;



    try {

        const q = query(colRef, where("PROGRAMA", "==", nombrePrograma));

        const snap = await getDocs(q);

        const batch = writeBatch(db);

       

        snap.forEach(docSnap => {

            batch.delete(docSnap.ref);

        });

       

        await batch.commit();

        alert(`✅ Programa "${nombrePrograma}" eliminado completamente.`);

    } catch (err) {

        console.error("Error al eliminar programa:", err);

        alert("❌ Error: " + err.message);

    }

};

window.prepareEdit = async (id) => {

    selectedDocId = id;

    // PRIMERO: Verificar si estamos editando un módulo dentro de un programa
    let dt = null;
    if (window.editandoProgramaActivo) {
        const modEnTemporal = modulosTemporales.find(m => m.id === id);
        if (modEnTemporal) dt = modEnTemporal;
    }

    // SEGUNDO: Si no está en modulosTemporales, cargar desde Firebase
    if (!dt) {
        const snap = await getDoc(doc(db, "programaciones", id));
        if (snap.exists()) dt = snap.data();
    }

    if (dt) {
        // Cambiar a MÓDULO si estamos editando dentro de un programa
        if (window.editandoProgramaActivo && dt.TIPO === "MÓDULO") {
            document.getElementById('regType').value = "CURSO";
            document.getElementById('regType').dispatchEvent(new Event('change'));
        }

        // Cargar todos los campos
        [...CAMPOS_CABECERA, ...CAMPOS_GESTION].forEach(c => {
            const el = document.getElementById(`f_${c.replace(/ /g, "_")}`);
            if (el) el.value = dt[c] || "";
        });
        
        const elCod = document.getElementById('f_CODIGO_PROGRAMA');
        if (elCod) {
            elCod.value = dt["CODIGO-PROGRAMA"] || dt["f_CODIGO_PROGRAMA"] || "";
        }

        CAMPOS_CHECKBOX.forEach(c => {
            const el = document.getElementById(`f_${c.replace(/ /g, "_")}`);
            if (el) el.checked = dt[c] === "SI";
        });

        const elDocente = document.getElementById('f_Docente');
        if (elDocente && elDocente.multiple) {
            const docentesGuardados = (dt["Docente"] || "").split(',').map(s => s.trim());
            Array.from(elDocente.options).forEach(option => {
                option.selected = docentesGuardados.includes(option.value);
            });
        }

        const precioSinfoEl = document.getElementById('f_Precio_Sinfo');
        if (precioSinfoEl) {
            precioSinfoEl.dispatchEvent(new Event('input')); // Trigger calculation for discounted prices
        }


        // IMPORTANTE: Crear estructura de horario ANTES de llenarla
        const modalidad = dt["MODALIDAD MÓDULO"] || "Online";
        updateHorarioUI(modalidad);

        // Esperar a que el DOM esté actualizado
        if (dt.Horario) {
            await new Promise(resolve => requestAnimationFrame(resolve));
            rellenarHorarioVisual(dt.Horario);
        }

        // Abrir la sección de configuración si está cerrada
        const configContainer = document.getElementById('configSection');
        if (configContainer) {
            const configHeader = configContainer.querySelector('.section-header-collapsible');
            const contentSection = configHeader.nextElementSibling;
            // Verificar si está cerrada (maxHeight === '0px' o display === 'none')
            if (contentSection && (contentSection.style.maxHeight === '0px' || contentSection.style.display === 'none')) {
                toggleSection(configHeader);
            }
        }

        // Scroll hacia el formulario para editar (con retardo para permitir animación de apertura)
        setTimeout(() => {
            const formElement = document.getElementById('adminForm');
            if (formElement) {
                formElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
            } else {
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }
        }, 300);
    }

};





function rellenarHorarioVisual(horarioStr) {

    if (!horarioStr || typeof horarioStr !== 'string') return;

    // 1. Asegurarse de que los bloques estén creados según la modalidad actual
    const modalidad = document.getElementById('f_MODALIDAD_MÓDULO')?.value || "Online";
    updateHorarioUI(modalidad);

    // 2. PRIMERO: Limpiar todos los bloques antes de rellenar
    document.querySelectorAll('.horario-bloque').forEach(bloqueEl => {
        bloqueEl.querySelectorAll('.btn-dia').forEach(btn => btn.classList.remove('active'));
        const inputIni = bloqueEl.querySelector('.t-ini');
        const inputFin = bloqueEl.querySelector('.t-fin');
        if (inputIni) inputIni.value = '';
        if (inputFin) inputFin.value = '';
    });

    // 3. Separar los bloques (usualmente divididos por " | ") y filtrar vacíos
    const bloques = horarioStr.split(' | ').filter(b => b.trim());

    bloques.forEach(bloqueTexto => {
        if (!bloqueTexto.trim()) return;

        // Extraer partes: "BLOQUE: ONLINE: Lun-Mar (08:00 a 10:00)"
        const match = bloqueTexto.match(/BLOQUE: (.*?): (.*?) \((.*?) a (.*?)\)/);
        if (match) {
            const [_, tipo, diasStr, horaIni, horaFin] = match;
            const diasArray = diasStr.split('-').map(s => s.trim());

            // Buscar el contenedor del bloque correcto (Online o Presencial)
            // Usar una bandera para asegurar que solo rellena UNA vez por tipo
            let bloqueEncontrado = false;
            document.querySelectorAll('.horario-bloque').forEach(bloqueEl => {
                const titulo = bloqueEl.querySelector('p')?.textContent || '';

                if (titulo.includes(tipo) && !bloqueEncontrado) {
                    bloqueEncontrado = true;
                    
                    // Marcar días
                    bloqueEl.querySelectorAll('.btn-dia').forEach(btn => {
                        if (diasArray.includes(btn.textContent)) {
                            btn.classList.add('active');
                        }
                    });
                    
                    // Rellenar horas
                    const inputIni = bloqueEl.querySelector('.t-ini');
                    const inputFin = bloqueEl.querySelector('.t-fin');
                    if (inputIni) inputIni.value = horaIni;
                    if (inputFin) inputFin.value = horaFin;
                }
            });
        }
    });
}





// Calcula una nueva fecha desplazada por `diasMover` (enteros, puede ser negativo).

// Se aplica el desplazamiento en días calendario y luego se ajusta para evitar domingos y feriados

// Si el desplazamiento es positivo, avanzamos hasta encontrar una fecha válida; si es negativo, retrocedemos.

function calcularDesplazamientoFecha(fechaBase, diasMover) {

    if (!fechaBase) return fechaBase;



    const dir = diasMover >= 0 ? 1 : -1;

    // Fecha tentativa: aplicamos desplazamiento en días calendario

    const f = new Date(fechaBase + 'T00:00:00');

    f.setDate(f.getDate() + diasMover);



    // Ajustamos solo para saltar feriados (los domingos SÍ pueden tener clases)

    let safety = 0;

    while (FERIADOS_2026.includes(f.toISOString().split('T')[0]) && safety < 365) {

        f.setDate(f.getDate() + dir);

        safety++;

    }



    return f.toISOString().split('T')[0];

}



async function ejecutarCascadaProgramas(nombrePrograma, ordenActual, diasMover) {

    if (diasMover === 0) return;



    try {

        // Obtenemos todos los registros del programa y filtramos por orden en el cliente

        const q = query(colRef, where("PROGRAMA", "==", nombrePrograma));

        const snap = await getDocs(q);

        const batch = writeBatch(db);



        console.debug('ejecutarCascadaProgramas: encontrados', snap.size, 'doc(s) para programa', nombrePrograma, 'ordenActual:', ordenActual, 'diasMover:', diasMover);



        snap.forEach(docSnap => {

            const data = docSnap.data();

            const orden = parseInt(data["Modulo Orden"]) || 0;

            if (orden > ordenActual) {

                const fechaBase = data["Fecha de inicio"];

                const nuevaFecha = calcularDesplazamientoFecha(fechaBase, diasMover);

                batch.set(doc(db, "programaciones", docSnap.id), {

                    "Fecha de inicio": nuevaFecha

                }, { merge: true });

                console.debug('ejecutarCascadaProgramas: program', nombrePrograma, '-> update', docSnap.id, 'orden', orden, fechaBase, '=>', nuevaFecha);

            }

        });



        await batch.commit();

    } catch (err) {

        console.error('Error en ejecutarCascadaProgramas:', err);

        throw err;

    }

}



// Función para clonar un registro o un programa completo

window.cloneRecord = async (id, nombrePrograma = null) => {
    if (!confirm("¿Deseas clonar este registro? Se creará una copia totalmente independiente.")) return;

    try {
        if (nombrePrograma && nombrePrograma !== 'Sin Programa') {
            // CASO A: Clonar un Programa Completo
            const q = query(colRef, where("PROGRAMA", "==", nombrePrograma));
            const snap = await getDocs(q);
            const batch = writeBatch(db);
            
            // Creamos un sufijo único (ej: COPIA-1420) para evitar colisiones de nombres
            const idUnico = Math.floor(Math.random() * 10000);
            const nuevoNombrePrograma = `${nombrePrograma} (CLON-${idUnico})`;

            snap.forEach(docSnap => {
                const data = docSnap.data();
                // Creamos una referencia nueva (ID de documento nuevo)
                const newRef = doc(collection(db, "programaciones"));
                
                // Extraemos los datos omitiendo el campo ID si existiera en el data
                const { id: _, ...cleanData } = data;

                const dataClon = {
                    ...cleanData,
                    PROGRAMA: nuevoNombrePrograma, // Nombre único para desvincularlo del original
                    timestamp: new Date()
                };

                batch.set(newRef, dataClon);
            });

            await batch.commit();
            alert(`✅ Programa clonado como: ${nuevoNombrePrograma}. Ahora puedes editar su nombre libremente.`);
            location.reload();

        } else {
            // CASO B: Clonar un Curso o Módulo individual
            const snap = await getDoc(doc(db, "programaciones", id));
            if (snap.exists()) {
                const data = snap.data();
                const { id: _, ...dataToClone } = data;

                await addDoc(colRef, {
                    ...dataToClone,
                    // Si es módulo de un programa, mantenemos el programa pero marcamos el curso
                    "MODULO-CURSO": `${dataToClone["MODULO-CURSO"] || "Sin Nombre"} (COPIA)`,
                    timestamp: new Date()
                });

                alert("✅ Registro individual clonado con éxito.");
                location.reload();
            }
        }
    } catch (err) {
        console.error("Error al clonar:", err);
        alert("Error: " + err.message);
    }
};


// Selección de elementos
const inputNRC = document.getElementById('filterNRC');
const inputNombre = document.getElementById('filterNombre');
const tablaBody = document.getElementById('adminTableBody');

// Función principal de filtrado
function filtrarTabla() {
    const valNRC = inputNRC ? inputNRC.value.toLowerCase() : "";
    const valNombre = inputNombre ? inputNombre.value.toLowerCase() : "";
    const estaFiltrando = valNRC !== "" || valNombre !== "";

    const filas = Array.from(tablaBody.querySelectorAll('tr'));

    if (!estaFiltrando) {
        // Si no hay filtros, restauramos el estado original: master visible, hijos ocultos
        filas.forEach(f => {
            f.style.display = "";
            if (f.classList.contains('child-row-style')) {
                f.classList.add('hidden-row');
            }
            const btn = f.querySelector('.expand-btn');
            if (btn) {
                btn.textContent = '▸';
                btn.setAttribute('aria-expanded', 'false');
            }
        });
        return;
    }

    // Ocultar todo inicialmente para aplicar el filtro
    filas.forEach(f => f.style.display = "none");

    // Agrupar por programas para manejar la jerarquía
    const masterRows = filas.filter(f => f.classList.contains('prog-master-row'));
    
    masterRows.forEach(master => {
        const expandBtn = master.querySelector('.expand-btn');
        const progId = expandBtn ? expandBtn.getAttribute('data-prog') : null;
        const childRows = filas.filter(f => f.classList.contains(`prog-child-${progId}`));

        // Verificamos si el master o alguno de sus hijos coincide con los filtros
        const matchMaster = master.textContent.toLowerCase().includes(valNRC) && 
                            master.textContent.toLowerCase().includes(valNombre);
        
        const algunHijoCoincide = childRows.some(h => 
            h.textContent.toLowerCase().includes(valNRC) && 
            h.textContent.toLowerCase().includes(valNombre)
        );

        if (matchMaster || algunHijoCoincide) {
            master.style.display = "";
            // Si coincide el programa, mostramos TODOS sus módulos y expandimos visualmente
            childRows.forEach(h => {
                h.style.display = "";
                h.classList.remove('hidden-row');
            });
            if (expandBtn) {
                expandBtn.textContent = '▾';
                expandBtn.setAttribute('aria-expanded', 'true');
            }
        }
    });

    // Cursos independientes (los que no son ni master ni hijos de programa)
    filas.filter(f => !f.classList.contains('prog-master-row') && !f.classList.contains('child-row-style')).forEach(curso => {
        if (curso.textContent.toLowerCase().includes(valNRC) && 
            curso.textContent.toLowerCase().includes(valNombre)) {
            curso.style.display = "";
        }
    });
}

// Escuchadores de eventos para tiempo real
if (inputNRC) inputNRC.addEventListener('input', filtrarTabla);
if (inputNombre) inputNombre.addEventListener('input', filtrarTabla);

document.getElementById('btnFinalizar').onclick = () => location.reload();

document.getElementById('btnLogout').onclick = () => signOut(auth);

// --- GESTIÓN DE CRUCES DE HORARIO POR DOCENTE ---
function checkTeacherConflicts(docenteName) {
    const container = document.getElementById('conflictResultsContainer');
    if (!docenteName) {
        container.innerHTML = '';
        return;
    }

    const allDocs = window.lastDashboardDocs || [];
    const teacherDocs = allDocs.filter(d => (d.Docente || "").includes(docenteName));

    if (teacherDocs.length === 0) {
        container.innerHTML = '<p style="padding:20px; color:#64748b;">No hay horarios asignados para este docente.</p>';
        return;
    }

    // 1. ORDENAMIENTO INICIAL
    teacherDocs.sort((a, b) => (a["Fecha de inicio"] || "").localeCompare(b["Fecha de inicio"] || ""));

    // 2. LÓGICA DE AGRUPACIÓN PARA EL RESUMEN (El fragmento que analizamos)
    const scheduleGroups = {};
    teacherDocs.forEach(doc => {
        const sched = doc.Horario || "Sin Horario";
        if (!scheduleGroups[sched]) {
            scheduleGroups[sched] = {
                horario: sched,
                inicio: doc["Fecha de inicio"] || "---",
                fin: doc["Fecha de fin"] || "---",
                cursos: new Set()
            };
        }
        // Actualizar fechas extremas del grupo
        if (doc["Fecha de inicio"] && (scheduleGroups[sched].inicio === "---" || doc["Fecha de inicio"] < scheduleGroups[sched].inicio)) 
            scheduleGroups[sched].inicio = doc["Fecha de inicio"];
        if (doc["Fecha de fin"] && (scheduleGroups[sched].fin === "---" || doc["Fecha de fin"] > scheduleGroups[sched].fin)) 
            scheduleGroups[sched].fin = doc["Fecha de fin"];
        
        scheduleGroups[sched].cursos.add(doc["MODULO-CURSO"] || doc["PROGRAMA"]);
    });

    const groupedSchedules = Object.values(scheduleGroups).sort((a, b) => a.inicio.localeCompare(b.inicio));

    // 3. GENERACIÓN DEL HTML (Resumen + Tabla)
    let html = `
        <div style="background: #f0f9ff; padding: 15px; border-radius: 8px; border: 1px solid #bae6fd; margin-bottom: 20px;">
            <h3 style="font-size: 0.95rem; color: #0369a1; margin-bottom: 12px; display: flex; align-items: center; gap: 8px;">
                <span style="font-size: 1.2rem;">📋</span> Resumen de Disponibilidad: ${docenteName}
            </h3>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(350px, 1fr)); gap: 12px;">
                ${groupedSchedules.map(g => `
                    <div style="background: white; padding: 12px; border-radius: 8px; border: 1px solid #e2e8f0; font-size: 0.85rem; box-shadow: 0 1px 2px rgba(0,0,0,0.05);">
                        <div style="color: #0ea5e9; font-weight: 700; margin-bottom: 6px; font-size: 0.9rem;">⏰ ${g.horario}</div>
                        <div style="color: #1e293b; font-weight: 600; margin-bottom: 4px;">📅 Periodo: ${g.inicio} al ${g.fin}</div>
                        <div style="color: #64748b; font-size: 0.75rem; line-height: 1.4;">
                            <strong>Cursos ocupando este horario:</strong><br>
                            ${Array.from(g.cursos).join(', ')}
                        </div>
                    </div>
                `).join('')}
            </div>
        </div>

        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
            <h3 style="font-size: 0.95rem; color: #1e293b; margin: 0;">Análisis Detallado de Conflictos</h3>
            <button onclick="generateTeacherGantt('${docenteName}')" class="btn-primary" style="font-size: 0.8rem; padding: 6px 12px; background: #8b5cf6; border: none; border-radius: 6px; cursor: pointer; color: white; font-weight: 600; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">📊 Generar Gráfico Gantt</button>
        </div>
        <div id="teacherGanttContainer"></div>
        <div class="table-container" style="margin-top:10px; overflow-x:auto;">
            <table class="report-table" style="min-width: 800px;">
                <thead>
                    <tr>
                        <th>
                            Programa / Módulo<br>
                            <input type="text" id="filterConflictPrograma" placeholder="Filtrar programa..." style="margin-top: 4px; padding: 4px; font-size: 0.75rem; border-radius: 4px; border: 1px solid #cbd5e1; width: 100%; box-sizing: border-box; font-weight: normal;" onkeyup="filterConflictTable()">
                        </th>
                        <th>
                            Periodo (Desde - Hasta)<br>
                            <div style="display: flex; gap: 4px; margin-top: 4px;">
                                <input type="date" id="filterConflictFechaInicio" style="padding: 4px; font-size: 0.70rem; border-radius: 4px; border: 1px solid #cbd5e1; flex: 1; box-sizing: border-box; font-weight: normal;" onchange="filterConflictTable()" title="Fecha Desde">
                                <input type="date" id="filterConflictFechaFin" style="padding: 4px; font-size: 0.70rem; border-radius: 4px; border: 1px solid #cbd5e1; flex: 1; box-sizing: border-box; font-weight: normal;" onchange="filterConflictTable()" title="Fecha Hasta">
                            </div>
                        </th>
                        <th>
                            Horario Detallado<br>
                            <input type="text" id="filterConflictHorario" placeholder="Filtrar horario..." style="margin-top: 4px; padding: 4px; font-size: 0.75rem; border-radius: 4px; border: 1px solid #cbd5e1; width: 100%; box-sizing: border-box; font-weight: normal;" onkeyup="filterConflictTable()">
                        </th>
                        <th>
                            Estado<br>
                            <select id="filterConflictEstado" style="margin-top: 4px; padding: 4px; font-size: 0.75rem; border-radius: 4px; border: 1px solid #cbd5e1; width: 100%; box-sizing: border-box; font-weight: normal;" onchange="filterConflictTable()">
                                <option value="">Todos</option>
                                <option value="ok">OK</option>
                                <option value="cruce">Cruce detectado</option>
                            </select>
                        </th>
                    </tr>
                </thead>
                <tbody id="conflictTableBody">
    `;

    // 4. BUCLE DE DETECCIÓN DE CONFLICTOS (Tu lógica original)
    for (let i = 0; i < teacherDocs.length; i++) {
        const docA = teacherDocs[i];
        const scheduleA = parseHorario(docA.Horario);
        let hasConflict = false;
        let conflictDetails = [];

        for (let j = 0; j < teacherDocs.length; j++) {
            if (i === j) continue;
            const docB = teacherDocs[j];
            
            if (datesOverlap(docA["Fecha de inicio"], docA["Fecha de fin"], docB["Fecha de inicio"], docB["Fecha de fin"])) {
                const scheduleB = parseHorario(docB.Horario);
                const overlap = checkScheduleOverlap(scheduleA, scheduleB);
                if (overlap) {
                    hasConflict = true;
                    conflictDetails.push(`Cruce con: ${docB["MODULO-CURSO"] || docB["PROGRAMA"]} (${overlap})`);
                }
            }
        }

        html += `
            <tr style="${hasConflict ? 'background:#fff1f2;' : ''}">
                <td class="col-conflict-programa">
                    <strong>${docA["MODULO-CURSO"] || docA["PROGRAMA"]}</strong><br>
                    <small style="color:#64748b;">NRC: ${docA.NRC || '--'}</small>
                </td>
                <td class="col-conflict-periodo" data-inicio="${docA["Fecha de inicio"]}" data-fin="${docA["Fecha de fin"]}">${docA["Fecha de inicio"]} al ${docA["Fecha de fin"]}</td>
                <td class="col-conflict-horario" style="font-size:0.8rem;">${docA.Horario || '--'}</td>
                <td class="col-conflict-estado">
                    ${hasConflict 
                        ? `<span style="color:#e11d48; font-weight:bold;">⚠️ CRUCE DETECTADO</span><br><small style="color:#e11d48;">${conflictDetails.join('<br>')}</small>` 
                        : '<span style="color:#10b981; font-weight:bold;">✅ OK</span>'}
                </td>
            </tr>
        `;
    }

    html += `</tbody></table></div>`;
    container.innerHTML = html;
}


function parseHorario(str) {
    if (!str) return [];
    return str.split(' | ').map(b => {
        const match = b.match(/BLOQUE: (.*?): (.*?) \((.*?) a (.*?)\)/);
        return match ? { type: match[1], days: match[2].split('-').map(d => d.trim()), start: match[3], end: match[4] } : null;
    }).filter(Boolean);
}

function datesOverlap(sA, eA, sB, eB) { return (sA && eA && sB && eB) ? (sA <= eB && eA >= sB) : false; }

function checkScheduleOverlap(schedA, schedB) {
    for (const bA of schedA) {
        for (const bB of schedB) {
            const commonDays = bA.days.filter(d => bB.days.includes(d));
            if (commonDays.length > 0 && bA.start < bB.end && bB.start < bA.end) {
                return `Días: ${commonDays.join(', ')} (${bA.start}-${bA.end} vs ${bB.start}-${bB.end})`;
            }
        }
    }
    return null;
}

window.generateTeacherGantt = (docenteName) => {
    const container = document.getElementById('teacherGanttContainer');
    if (!container) return;

    const allDocs = window.lastDashboardDocs || [];
    const teacherDocs = allDocs.filter(d => (d.Docente || "").includes(docenteName));

    if (teacherDocs.length === 0) {
        container.innerHTML = '<p style="color:#64748b; font-size:0.85rem; padding: 10px;">No hay datos para graficar.</p>';
        return;
    }

    const valProg = (document.getElementById('filterConflictPrograma')?.value || '').toLowerCase();
    const valFInicio = document.getElementById('filterConflictFechaInicio')?.value;
    const valFFin = document.getElementById('filterConflictFechaFin')?.value;
    const valHor = (document.getElementById('filterConflictHorario')?.value || '').toLowerCase();
    const valEst = (document.getElementById('filterConflictEstado')?.value || '').toLowerCase();

    let minDate = new Date("2099-12-31");
    let maxDate = new Date("2000-01-01");
    const validDocs = [];

    teacherDocs.forEach((docA, i) => {
        if(docA["Fecha de inicio"] && docA["Fecha de fin"]) {
            const start = new Date(docA["Fecha de inicio"] + "T00:00:00");
            const end = new Date(docA["Fecha de fin"] + "T00:00:00");
            if (start < minDate) minDate = start;
            if (end > maxDate) maxDate = end;
            
            let hasConflict = false;
            let conflictDetailsList = [];
            const scheduleA = parseHorario(docA.Horario);
            for (let j = 0; j < teacherDocs.length; j++) {
                if (i === j) continue;
                const docB = teacherDocs[j];
                if (datesOverlap(docA["Fecha de inicio"], docA["Fecha de fin"], docB["Fecha de inicio"], docB["Fecha de fin"])) {
                    const scheduleB = parseHorario(docB.Horario);
                    const overlapDetail = checkScheduleOverlap(scheduleA, scheduleB);
                    if (overlapDetail) {
                        hasConflict = true;
                        conflictDetailsList.push(`• ${docB["MODULO-CURSO"] || docB["PROGRAMA"]}\n  NRC: ${docB.NRC || '--'}\n  Horario: ${docB.Horario}\n  Detalle: ${overlapDetail}`);
                    }
                }
            }

            const prog = (docA["MODULO-CURSO"] || docA["PROGRAMA"] || '').toLowerCase();
            const hor = (docA.Horario || '').toLowerCase();
            const est = hasConflict ? 'cruce' : 'ok';
            const rowInicio = docA["Fecha de inicio"];
            const rowFin = docA["Fecha de fin"];

            let match = true;
            if (valProg && !prog.includes(valProg)) match = false;
            if (valHor && !hor.includes(valHor)) match = false;
            if (valEst) {
                if (valEst === 'ok' && est !== 'ok') match = false;
                if (valEst === 'cruce' && est !== 'cruce') match = false;
            }
            if (valFInicio && rowFin && rowFin < valFInicio) match = false;
            if (valFFin && rowInicio && rowInicio > valFFin) match = false;

            if (match) {
                if (start < minDate) minDate = start;
                if (end > maxDate) maxDate = end;
                
                validDocs.push({
                    nombre: docA["MODULO-CURSO"] || docA["PROGRAMA"],
                    inicio: docA["Fecha de inicio"],
                    fin: docA["Fecha de fin"],
                    startObj: start,
                    endObj: end,
                    conflict: hasConflict,
                    conflictDetails: conflictDetailsList,
                    horario: docA.Horario || 'Sin horario',
                    nrc: docA.NRC || '--'
                });
            }
        }
    });

    if (validDocs.length === 0) {
        container.innerHTML = '<p style="color:#64748b; font-size:0.85rem; padding: 10px;">Los cursos carecen de fechas válidas para armar el diagrama o no coinciden con los filtros aplicados.</p>';
        return;
    }

    validDocs.sort((a, b) => a.startObj - b.startObj);
    const totalDays = Math.round((maxDate - minDate) / (1000 * 60 * 60 * 24)) + 1;
    const timelineWidth = Math.max(600, totalDays * 25); // Al menos 25px por día
    
    // --- LÓGICA DE AGRUPACIÓN POR MESES ---
    const months = [];
    let currentMonthStr = "";
    let currentMonthStart = 0;
    
    for(let d = 0; d < totalDays; d++) {
        const currentD = new Date(minDate.getTime() + d * 24 * 60 * 60 * 1000);
        const monthName = currentD.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }).toUpperCase();
        if (monthName !== currentMonthStr) {
            if (currentMonthStr !== "") {
                months.push({ name: currentMonthStr, start: currentMonthStart, length: d - currentMonthStart });
            }
            currentMonthStr = monthName;
            currentMonthStart = d;
        }
    }
    if (currentMonthStr !== "") {
        months.push({ name: currentMonthStr, start: currentMonthStart, length: totalDays - currentMonthStart });
    }

    let html = `
        <div style="margin-top: 15px; margin-bottom: 25px; background: #f8fafc; padding: 20px 0; border-radius: 8px; border: 1px dashed #cbd5e1; overflow-x: auto; position: relative;">
            <div style="min-width: ${320 + timelineWidth}px; position: relative; z-index: 1; padding: 0 20px;">
                
                <!-- Encabezado de Meses y Días -->
                <div style="display: flex; margin-bottom: 10px; border-bottom: 2px solid #cbd5e1; padding-bottom: 5px;">
                    <div class="sticky-col-header" style="width: 320px; min-width: 320px; font-size: 0.75rem; font-weight: 700; color: #475569; display: flex; align-items: flex-end; position: sticky; left: 20px; background: #f8fafc; z-index: 11; padding-bottom: 5px; border-right: 1px solid #cbd5e1; padding-right: 15px;">Programa / Módulo</div>
                    <div style="flex: 1; position: relative; height: 45px;">
    `;

    months.forEach(m => {
        const leftPerc = (m.start / totalDays) * 100;
        const widthPerc = (m.length / totalDays) * 100;
        html += `
                        <div style="position: absolute; left: ${leftPerc}%; top: 0; width: ${widthPerc}%; height: 15px; display: flex; align-items: center; justify-content: center; border-bottom: 1px solid #cbd5e1; border-left: 1px solid #cbd5e1; background: #e2e8f0; font-size: 0.65rem; font-weight: bold; color: #475569; box-sizing: border-box; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; border-radius: 4px 4px 0 0;">
                            ${m.name}
                        </div>
        `;
    });

    for(let d = 0; d < totalDays; d++) {
        const currentD = new Date(minDate.getTime() + d * 24 * 60 * 60 * 1000);
        const dayStr = currentD.toLocaleDateString('es-ES', { weekday: 'short' }).substring(0, 2).toUpperCase(); 
        const dateStr = currentD.getDate();
        const leftPerc = (d / totalDays) * 100;
        const isWeekend = currentD.getDay() === 0 || currentD.getDay() === 6;
        const color = isWeekend ? '#ef4444' : '#334155';
        
        html += `
                        <div style="position: absolute; left: ${leftPerc}%; top: 15px; width: ${100/totalDays}%; height: 30px; display: flex; flex-direction: column; align-items: center; justify-content: flex-end;">
                            <span style="font-size: 0.55rem; color: #94a3b8;">${dayStr}</span>
                            <span style="font-size: 0.7rem; font-weight: bold; color: ${color};">${dateStr}</span>
                        </div>
        `;
    }
    html += `               </div>
                </div>
    `;
    
    validDocs.forEach((doc) => {
        const leftDays = Math.round((doc.startObj - minDate) / (1000 * 60 * 60 * 24));
        const durationDays = Math.round((doc.endObj - doc.startObj) / (1000 * 60 * 60 * 24)) + 1;
        
        const bgColor = doc.conflict ? '#ef4444' : '#10b981'; 
        const borderColor = doc.conflict ? '#b91c1c' : '#059669';

        const parsedSched = parseHorario(doc.horario);
        const activeDaysAbrev = new Set();
        parsedSched.forEach(b => b.days.forEach(d => activeDaysAbrev.add(d)));
        const diasSemana = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

        let boxesHtml = '';
        for (let dayOffset = 0; dayOffset < durationDays; dayOffset++) {
            const currentD = new Date(doc.startObj.getTime() + dayOffset * 24 * 60 * 60 * 1000);
            const iso = currentD.toISOString().split('T')[0];
            const dayAbrev = diasSemana[currentD.getDay()];
            
            if (activeDaysAbrev.has(dayAbrev) && !FERIADOS_2026.includes(iso)) {
                const globalDayOffset = leftDays + dayOffset;
                const leftPerc = (globalDayOffset / totalDays) * 100;
                const widthPerc = (1 / totalDays) * 100;
                
                let tooltipConflict = doc.conflict ? `\n\n⚠️ CRUCE CON:\n${doc.conflictDetails.join('\n\n')}` : '';

                boxesHtml += `
                    <div style="position: absolute; left: ${leftPerc}%; width: ${widthPerc}%; height: 100%; display: flex; align-items: center; justify-content: center; padding: 2px; box-sizing: border-box;" title="${doc.nombre}\nInicio: ${doc.inicio}\nFin: ${doc.fin}\n${doc.horario}\nDía: ${iso}${tooltipConflict}">
                        <div style="width: 100%; height: 100%; background: ${bgColor}; border: 1px solid ${borderColor}; border-radius: 4px; display: flex; align-items: center; justify-content: center; color: white; font-size: 0.6rem; font-weight: bold; overflow: hidden; box-shadow: 0 1px 2px rgba(0,0,0,0.1);">
                            ${doc.conflict ? '⚠️' : '✅'}
                        </div>
                    </div>
                `;
            }
        }

        html += `
            <div style="display: flex; align-items: center; margin-bottom: 12px; transition: background 0.2s; padding: 0; border-radius: 4px; position: relative; z-index: 1;" onmouseover="this.style.background='#f1f5f9'; this.querySelector('.sticky-col').style.background='#f1f5f9';" onmouseout="this.style.background='transparent'; this.querySelector('.sticky-col').style.background='#f8fafc';">
                <div class="sticky-col" style="width: 320px; min-width: 320px; font-size: 0.75rem; color: #334155; white-space: normal; padding: 4px 15px 4px 0; position: sticky; left: 20px; background: #f8fafc; z-index: 10; border-right: 1px solid #cbd5e1; box-shadow: 2px 0 4px rgba(0,0,0,0.05); transition: background 0.2s;">
                    <strong>${doc.nombre}</strong><br>
                    <span style="color: #64748b; font-size: 0.7rem;"><strong>NRC:</strong> ${doc.nrc}<br><strong>Horario:</strong> ${doc.horario}</span>
                </div>
                <div style="flex: 1; position: relative; height: 32px; background: transparent; border-radius: 6px;">
                    ${boxesHtml}
                </div>
            </div>
        `;
    });

    html += `
                <!-- Cuadrícula de Fondo -->
                <div style="position: absolute; top: 55px; bottom: 0; left: 340px; right: 20px; pointer-events: none; z-index: 0; display: flex;">
    `;
    for(let d = 0; d < totalDays; d++) {
        const currentD = new Date(minDate.getTime() + d * 24 * 60 * 60 * 1000);
        const isWeekend = currentD.getDay() === 0 || currentD.getDay() === 6;
        const bgColor = isWeekend ? 'rgba(226, 232, 240, 0.4)' : 'transparent';
        
        html += `
                    <div style="flex: 1; border-left: 1px dashed #cbd5e1; background: ${bgColor}; height: 100%; box-sizing: border-box;"></div>
        `;
    }
    html += `
                </div>
        </div>
        <div style="margin-top: 15px; font-size: 0.8rem; display: flex; gap: 20px; justify-content: center;">
            <div style="display: flex; align-items: center; gap: 6px;">
                <div style="width: 16px; height: 16px; background: #10b981; border: 1px solid #059669; border-radius: 4px;"></div> <span style="color:#334155; font-weight:600;">Disponible (OK)</span>
            </div>
            <div style="display: flex; align-items: center; gap: 6px;">
                <div style="width: 16px; height: 16px; background: #ef4444; border: 1px solid #b91c1c; border-radius: 4px;"></div> <span style="color:#334155; font-weight:600;">Cruce Detectado</span>
            </div>
        </div>
    </div>`;

    container.innerHTML = html;
};

window.filterConflictTable = () => {
    const valProg = (document.getElementById('filterConflictPrograma')?.value || '').toLowerCase();
    const valFInicio = document.getElementById('filterConflictFechaInicio')?.value;
    const valFFin = document.getElementById('filterConflictFechaFin')?.value;
    const valHor = (document.getElementById('filterConflictHorario')?.value || '').toLowerCase();
    const valEst = (document.getElementById('filterConflictEstado')?.value || '').toLowerCase();

    const tbody = document.getElementById('conflictTableBody');
    if (!tbody) return;

    const rows = tbody.querySelectorAll('tr');
    rows.forEach(row => {
        const prog = (row.querySelector('.col-conflict-programa')?.textContent || '').toLowerCase();
        const hor = (row.querySelector('.col-conflict-horario')?.textContent || '').toLowerCase();
        const est = (row.querySelector('.col-conflict-estado')?.textContent || '').toLowerCase();

        const tdPeriodo = row.querySelector('.col-conflict-periodo');
        const rowInicio = tdPeriodo?.getAttribute('data-inicio');
        const rowFin = tdPeriodo?.getAttribute('data-fin');

        let match = true;
        if (valProg && !prog.includes(valProg)) match = false;
        if (valHor && !hor.includes(valHor)) match = false;
        if (valEst) {
            if (valEst === 'ok' && !est.includes('ok')) match = false;
            if (valEst === 'cruce' && !est.includes('cruce')) match = false;
        }

        if (valFInicio && rowFin && rowFin < valFInicio) match = false;
        if (valFFin && rowInicio && rowInicio > valFFin) match = false;

        row.style.display = match ? '' : 'none';
    });

    const docenteName = document.getElementById('conflictDocenteSelector')?.value;
    const ganttContainer = document.getElementById('teacherGanttContainer');
    if (docenteName && ganttContainer && ganttContainer.innerHTML.trim() !== '') {
        generateTeacherGantt(docenteName);
    }
};

// --- EXPORTAR CATÁLOGO DE CAPACITACIONES A WORD ---
const btnExportCatalogWord = document.getElementById('btnExportCatalogWord');
if (btnExportCatalogWord) {
    btnExportCatalogWord.onclick = () => {
        const docs = window.lastDashboardDocs || [];
        if (docs.length === 0) {
            alert("No hay datos para exportar al catálogo.");
            return;
        }

        // 1. Separar Módulos (para agrupar en programas) y Cursos Independientes
        const modules = docs.filter(d => d.TIPO === "MÓDULO");
        const courses = docs.filter(d => d.TIPO !== "MÓDULO").sort((a, b) => (a["Fecha de inicio"] || "").localeCompare(b["Fecha de inicio"] || ""));

        const progMap = {};
        modules.forEach(m => {
            const prog = m.PROGRAMA || 'Sin Programa';
            if (!progMap[prog]) progMap[prog] = [];
            progMap[prog].push(m);
        });

        // 2. Construir contenido HTML (Estilos compatibles con MS Word)
        let content = "";
        Object.keys(progMap).sort().forEach(progName => {
            const mods = progMap[progName].sort((a, b) => (parseInt(a["Modulo Orden"]) || 0) - (parseInt(b["Modulo Orden"]) || 0));
            
            content += `<h2 style="color: #0054a6; font-size: 16pt; margin-top: 25px; font-family: Arial, sans-serif; border-bottom: 2px solid #0ea5e9; padding-bottom: 5px;">PROGRAMA: ${progName}</h2>`;
            content += `<table border="1" cellpadding="8" cellspacing="0" style="width: 100%; border-collapse: collapse; margin-bottom: 20px; font-family: Arial, sans-serif; font-size: 10pt; border: 1px solid #cbd5e1;">
                <thead>
                    <tr style="background-color: #f1f5f9; color: #1e293b;">
                        <th style="text-align: left; width: 30%;">Módulo / Curso</th>
                        <th style="text-align: center; width: 10%;">Modalidad</th>
                        <th style="text-align: center; width: 10%;">Duración</th>
                        <th style="text-align: left; width: 20%;">Horario</th>
                        <th style="text-align: center; width: 15%;">Fechas</th>
                        <th style="text-align: left; width: 15%;">Docente</th>
                    </tr>
                </thead>
                <tbody>`;
            
            mods.forEach(m => {
                content += `<tr>
                    <td><strong>${m["Modulo Orden"] ? `Mód. ${m["Modulo Orden"]}: ` : ''}</strong>${m["MODULO-CURSO"]}</td>
                    <td style="text-align: center;">${m["MODALIDAD MÓDULO"] || m["MODALIDAD PROGRAMA"] || '-'}</td>
                    <td style="text-align: center;">${m["Duracion"] || m["Duración"] || '-'} hrs</td>
                    <td>${m.Horario || '-'}</td>
                    <td style="text-align: center;">${m["Fecha de inicio"] || '-'} <br>al<br> ${m["Fecha de fin"] || '-'}</td>
                    <td>${m.Docente || '-'}</td>
                </tr>`;
            });
            content += `</tbody></table>`;
        });

        if (courses.length > 0) {
            content += `<h2 style="color: #10b981; font-size: 16pt; margin-top: 25px; font-family: Arial, sans-serif; border-bottom: 2px solid #10b981; padding-bottom: 5px;">CURSOS INDEPENDIENTES</h2>`;
            content += `<table border="1" cellpadding="8" cellspacing="0" style="width: 100%; border-collapse: collapse; margin-bottom: 20px; font-family: Arial, sans-serif; font-size: 10pt; border: 1px solid #cbd5e1;">
                <thead>
                    <tr style="background-color: #f1f5f9; color: #1e293b;">
                        <th style="text-align: left; width: 30%;">Curso</th>
                        <th style="text-align: center; width: 10%;">Modalidad</th>
                        <th style="text-align: center; width: 10%;">Duración</th>
                        <th style="text-align: left; width: 20%;">Horario</th>
                        <th style="text-align: center; width: 15%;">Fechas</th>
                        <th style="text-align: left; width: 15%;">Docente</th>
                    </tr>
                </thead>
                <tbody>`;
            courses.forEach(c => {
                content += `<tr>
                    <td><strong>${c.PROGRAMA || c["MODULO-CURSO"] || '-'}</strong></td>
                    <td style="text-align: center;">${c["MODALIDAD MÓDULO"] || c["MODALIDAD PROGRAMA"] || '-'}</td>
                    <td style="text-align: center;">${c["Duracion"] || c["Duración"] || '-'} hrs</td>
                    <td>${c.Horario || '-'}</td>
                    <td style="text-align: center;">${c["Fecha de inicio"] || '-'} <br>al<br> ${c["Fecha de fin"] || '-'}</td>
                    <td>${c.Docente || '-'}</td>
                </tr>`;
            });
            content += `</tbody></table>`;
        }

        // 3. Encabezados XML necesarios para que MS Word lo reconozca
        const fullHtml = `
            <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
            <head>
                <meta charset='utf-8'>
                <title>Catálogo de Capacitaciones CTTC</title>
            </head>
            <body style="font-family: Arial, sans-serif;">
                <div style="text-align: center; margin-bottom: 25px;">
                    <h1 style="color: #0054a6; font-size: 24pt; margin-bottom: 5px; font-family: Arial, sans-serif;">CATÁLOGO DE CAPACITACIONES</h1>
                    <p style="color: #64748b; font-size: 14pt; font-family: Arial, sans-serif;">CTTC SENATI - Programación Académica ${new Date().getFullYear()}</p>
                    <hr style="border: 0; border-bottom: 2px solid #10b981; margin-top: 15px; margin-bottom: 25px;">
                </div>
                ${content}
            </body>
            </html>
        `;
        
        // 4. Descargar usando un Blob formato MSWord
        const blob = new Blob(['\ufeff', fullHtml], { type: 'application/msword' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `Catalogo_CTTC_${new Date().getFullYear()}.doc`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    };
}