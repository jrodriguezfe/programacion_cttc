import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getFirestore, collection, onSnapshot, query, orderBy, updateDoc, doc, setDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";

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
const colRef = collection(db, "programaciones");
const teachersColRef = collection(db, "docentes");
const supervisionPlanRef = doc(db, "supervisionPlanes", "semestral");

let teacherIdMap = {};
let supervisionTeachers = [];
let supervisionPlan = { cfp: "CTTC", fecha: "", jefe: "", docentes: [], periodo: "2026-I" };
let supervisionSortDirection = 'asc';
let currentSupervisionPeriod = "2026-I";
let supervisionPlanUnsubscribe = null;
const supervisionLocalStorageKeyPrefix = "cttc-supervision-plan";
// Configuración de campos
const CAMPOS_MODAL = ["Part_Programa", "Part_Curso", "Part_Beca", "Part_Pago_Programa", "Part_Pago_Curso"];

// Estado de la aplicación
let selectedDocId = null;
let currentYear = "all";
let currentMonth = "all";
let currentDocente = "all";
let currentPrograma = "all";
let currentModuloQuery = "";
let currentNrcQuery = "";
let hideStartedCourses = false;
let showFechaFinColumn = false; // Nuevo estado para la columna Fecha Fin
let userLogged = null;
let lastSnapshotData = [];
let sortDateAsc = true; // Control de orden ascendente/descendente de fecha inicio
let sortDateEndAsc = true; // Control de orden ascendente/descendente de fecha fin
let defaultHojaHTML = null; // Plantilla base para Hoja de Especificaciones
let currentPrecioSinfo = 0;
let currentPrecioSinfo20Desc = 0;
let currentPrecioSinfo25Desc = 0;
let currentFilteredData = []; // Guardará el resultado de los filtros aplicados

let selectedEmpresas = []; // Almacena las empresas marcadas


// --- SEGURIDAD Y CARGA INICIAL ---
onAuthStateChanged(auth, (user) => {
    userLogged = user;
    const btn = document.getElementById('btnAuthNav');
    if (btn) {
        btn.textContent = user ? "Panel Admin" : "Acceso Administrador";
        btn.onclick = () => window.location.href = user ? 'admin.html' : 'login.html';
    }
    loadData(); 
});

// Cargar docentes dinámicamente
onSnapshot(query(teachersColRef), (snapshot) => {
    const newMap = {};
    snapshot.docs.forEach(doc => {
        const teacher = doc.data();
        if (teacher.nombre && teacher.dni) {
            newMap[teacher.nombre.toUpperCase()] = teacher.dni;
        }
    });
    supervisionTeachers = snapshot.docs
        .map(docSnapshot => ({ id: docSnapshot.id, nombre: docSnapshot.data().nombre }))
        .filter(teacher => teacher.nombre)
        .sort((a, b) => a.nombre.localeCompare(b.nombre));
    teacherIdMap = newMap;
    renderSupervisionTeachers();
    // Re-render data if it's already loaded to update any potential teacher info
    if (lastSnapshotData.length > 0) renderFromData(lastSnapshotData);
});

function getSupervisionLocalStorageKey(period = currentSupervisionPeriod) {
    return `${supervisionLocalStorageKeyPrefix}-${(period || 'semestral').trim() || 'semestral'}`;
}

function getDefaultSupervisionPeriod() {
    const now = new Date();
    const year = now.getFullYear();
    const semestre = now.getMonth() < 6 ? 'I' : 'II';
    return `${year}-${semestre}`;
}

function loadSupervisionPlan(period = currentSupervisionPeriod) {
    currentSupervisionPeriod = (period || getDefaultSupervisionPeriod()).trim() || getDefaultSupervisionPeriod();
    if (supervisionPlanUnsubscribe) supervisionPlanUnsubscribe();

    const planRef = doc(db, 'supervisionPlanes', currentSupervisionPeriod);
    supervisionPlanUnsubscribe = onSnapshot(planRef, (snapshot) => {
        if (snapshot.exists()) {
            supervisionPlan = { ...supervisionPlan, ...snapshot.data(), periodo: currentSupervisionPeriod };
            localStorage.setItem(getSupervisionLocalStorageKey(currentSupervisionPeriod), JSON.stringify(supervisionPlan));
        } else {
            loadLocalSupervisionPlan(currentSupervisionPeriod);
        }
        renderSupervisionTeachers();
    }, (error) => {
        console.warn('No se pudo leer el plan de supervisión desde Firebase:', error);
        loadLocalSupervisionPlan(currentSupervisionPeriod);
        renderSupervisionTeachers();
    });

    const periodField = document.getElementById('supervisionPeriodo');
    if (periodField) {
        const hasOption = Array.from(periodField.options).some(option => option.value === currentSupervisionPeriod);
        if (!hasOption) {
            const option = document.createElement('option');
            option.value = currentSupervisionPeriod;
            option.textContent = currentSupervisionPeriod;
            periodField.appendChild(option);
        }
        periodField.value = currentSupervisionPeriod;
    }
}

function loadLocalSupervisionPlan(period = currentSupervisionPeriod) {
    try {
        const localPlan = JSON.parse(localStorage.getItem(getSupervisionLocalStorageKey(period)) || 'null');
        if (localPlan) supervisionPlan = { ...supervisionPlan, ...localPlan, periodo: currentSupervisionPeriod };
        else supervisionPlan = { ...supervisionPlan, periodo: currentSupervisionPeriod };
    } catch (error) {
        console.warn('No se pudo leer la copia local del plan:', error);
        supervisionPlan = { ...supervisionPlan, periodo: currentSupervisionPeriod };
    }
}

function getSortedSupervisionTeachers() {
    return [...supervisionTeachers].sort((teacherA, teacherB) => {
        const savedA = (supervisionPlan.docentes || []).find(item => item.id === teacherA.id) || {};
        const savedB = (supervisionPlan.docentes || []).find(item => item.id === teacherB.id) || {};
        const dateA = savedA.fecha || '';
        const dateB = savedB.fecha || '';

        if (!dateA && !dateB) return teacherA.nombre.localeCompare(teacherB.nombre);
        if (!dateA) return supervisionSortDirection === 'asc' ? 1 : -1;
        if (!dateB) return supervisionSortDirection === 'asc' ? -1 : 1;

        const comparison = new Date(dateA) - new Date(dateB);
        return supervisionSortDirection === 'asc' ? comparison : comparison * -1;
    });
}

function renderSupervisionTeachers() {
    const body = document.getElementById('supervisionTeachersBody');
    if (!body) return;

    const savedTeachers = new Map((supervisionPlan.docentes || []).map(teacher => [teacher.id, teacher]));
    const sortedTeachers = getSortedSupervisionTeachers();
    const sortLabel = document.getElementById('supervisionSortFechaLabel');
    if (sortLabel) sortLabel.textContent = supervisionSortDirection === 'asc' ? '↑' : '↓';

    body.innerHTML = sortedTeachers.length > 0
        ? sortedTeachers.map(teacher => {
            const saved = savedTeachers.get(teacher.id) || {};
            const history = saved.historial || [];
            const historyHtml = history.length > 0
                ? history.map((item, index) => `<div class="supervision-history-item"><span>${item.fecha} <strong>(E)</strong></span><button type="button" class="supervision-history-delete" onclick="deleteSupervisionHistory('${teacher.id}', ${index})" title="Eliminar fecha ejecutada" aria-label="Eliminar fecha ejecutada">×</button></div>`).join('')
                : '<span class="supervision-no-history">Sin ejecuciones</span>';
            return `<tr>
                <td>${teacher.nombre}</td>
                <td><input type="date" class="supervision-date" data-teacher-id="${teacher.id}" value="${saved.fecha || ''}"></td>
                <td><select class="supervision-status" data-teacher-id="${teacher.id}">
                    <option value="P" ${saved.estado === 'P' || !saved.estado ? 'selected' : ''}>P - Programado</option>
                    <option value="E" ${saved.estado === 'E' ? 'selected' : ''}>E - Ejecutado</option>
                </select></td><td class="supervision-history">${historyHtml}</td>
            </tr>`;
        }).join('')
        : '<tr><td colspan="4" class="supervision-empty">No hay docentes registrados en Gestión Docente.</td></tr>';

    const cfp = document.getElementById('supervisionCfp');
    const fecha = document.getElementById('supervisionFecha');
    const jefe = document.getElementById('supervisionJefe');
    const periodo = document.getElementById('supervisionPeriodo');
    if (cfp) cfp.value = supervisionPlan.cfp || 'CTTC';
    if (fecha) fecha.value = supervisionPlan.fecha || '';
    if (jefe) jefe.value = supervisionPlan.jefe || '';
    if (periodo) periodo.value = currentSupervisionPeriod || supervisionPlan.periodo || getDefaultSupervisionPeriod();
}

window.deleteSupervisionHistory = async (teacherId, historyIndex) => {
    if (!userLogged) {
        const message = document.getElementById('supervisionSaveMessage');
        if (message) message.textContent = 'Debe iniciar sesión como administrador para eliminar historial.';
        return;
    }

    const teacher = (supervisionPlan.docentes || []).find(item => item.id === teacherId);
    const historyItem = teacher?.historial?.[historyIndex];
    if (!teacher || !historyItem) return;
    if (!confirm(`¿Eliminar del historial la supervisión del ${historyItem.fecha}?`)) return;

    teacher.historial.splice(historyIndex, 1);
    supervisionPlan = { ...supervisionPlan, docentes: supervisionPlan.docentes };
    localStorage.setItem(supervisionLocalStorageKey, JSON.stringify(supervisionPlan));
    renderSupervisionTeachers();

    try {
        await setDoc(supervisionPlanRef, { ...supervisionPlan, updatedAt: new Date() });
        const message = document.getElementById('supervisionSaveMessage');
        if (message) message.textContent = 'Historial eliminado.';
    } catch (error) {
        console.error('Error eliminando historial de supervisión:', error);
        const message = document.getElementById('supervisionSaveMessage');
        if (message) message.textContent = 'Historial eliminado localmente. Firebase rechazó la escritura por permisos.';
    }
};

function setupSupervisionPlan() {
    const openButton = document.getElementById('btnOpenSupervisionPlan');
    const modal = document.getElementById('supervisionPlanModal');
    const closeButton = document.getElementById('btnCloseSupervisionPlan');
    const saveButton = document.getElementById('btnSaveSupervisionPlan');
    const exportButton = document.getElementById('btnExportSupervisionExcel');
    const sortButton = document.getElementById('supervisionSortFechaBtn');
    const periodoInput = document.getElementById('supervisionPeriodo');
    if (!openButton || !modal || !closeButton || !saveButton || !exportButton) return;

    if (sortButton) {
        sortButton.addEventListener('click', () => {
            supervisionSortDirection = supervisionSortDirection === 'asc' ? 'desc' : 'asc';
            renderSupervisionTeachers();
        });
    }

    if (periodoInput) {
        periodoInput.addEventListener('change', (event) => {
            const nextPeriod = event.target.value.trim() || getDefaultSupervisionPeriod();
            loadSupervisionPlan(nextPeriod);
        });
    }

    openButton.addEventListener('click', (event) => {
        event.preventDefault();
        if (periodoInput && !periodoInput.value.trim()) {
            periodoInput.value = getDefaultSupervisionPeriod();
        }
        if (periodoInput && !Array.from(periodoInput.options).some(option => option.value === periodoInput.value)) {
            const option = document.createElement('option');
            option.value = periodoInput.value;
            option.textContent = periodoInput.value;
            periodoInput.appendChild(option);
        }
        loadSupervisionPlan(periodoInput ? periodoInput.value : currentSupervisionPeriod);
        modal.classList.remove('hidden');
        renderSupervisionTeachers();
    });
    closeButton.addEventListener('click', () => modal.classList.add('hidden'));
    modal.addEventListener('click', (event) => {
        if (event.target === modal) modal.classList.add('hidden');
    });
    saveButton.addEventListener('click', async () => {
        const message = document.getElementById('supervisionSaveMessage');
        if (!userLogged) {
            if (message) message.textContent = 'Debe iniciar sesión como administrador para guardar el plan.';
            return;
        }
        const selectedPeriod = (document.getElementById('supervisionPeriodo')?.value || currentSupervisionPeriod || getDefaultSupervisionPeriod()).trim() || getDefaultSupervisionPeriod();
        currentSupervisionPeriod = selectedPeriod;
        const previousTeachers = new Map((supervisionPlan.docentes || []).map(teacher => [teacher.id, teacher]));
        const docentes = supervisionTeachers.map(teacher => ({
            id: teacher.id,
            nombre: teacher.nombre,
            fecha: document.querySelector(`.supervision-date[data-teacher-id="${teacher.id}"]`)?.value || '',
            estado: document.querySelector(`.supervision-status[data-teacher-id="${teacher.id}"]`)?.value || 'P',
            historial: [...(previousTeachers.get(teacher.id)?.historial || [])]
        }));
        saveButton.disabled = true;
        docentes.forEach(teacher => {
            const previous = previousTeachers.get(teacher.id);
            if (teacher.estado === 'E' && teacher.fecha && (previous?.estado !== 'E' || previous?.fecha !== teacher.fecha)) {
                if (!teacher.historial.some(item => item.fecha === teacher.fecha)) {
                    teacher.historial.push({ fecha: teacher.fecha, ejecutadoEn: new Date().toISOString() });
                }
                teacher.fecha = '';
                teacher.estado = 'P';
            }
        });
        const planToSave = {
            cfp: document.getElementById('supervisionCfp').value.trim(),
            periodo: currentSupervisionPeriod,
            fecha: document.getElementById('supervisionFecha').value,
            jefe: document.getElementById('supervisionJefe').value.trim(),
            docentes
        };
        supervisionPlan = planToSave;
        localStorage.setItem(getSupervisionLocalStorageKey(currentSupervisionPeriod), JSON.stringify(supervisionPlan));
        renderSupervisionTeachers();
        try {
            await setDoc(doc(db, 'supervisionPlanes', currentSupervisionPeriod), {
                ...planToSave,
                updatedAt: new Date()
            });
            if (message) message.textContent = 'Plan guardado.';
        } catch (error) {
            console.error('Error guardando plan de supervisión:', error);
            if (message) message.textContent = error.code === 'permission-denied'
                ? 'Guardado local. Firebase rechazó la escritura por permisos.'
                : `Guardado local. Error Firebase: ${error.message}`;
        } finally {
            saveButton.disabled = false;
        }
    });
    exportButton.addEventListener('click', () => {
        const rows = [];
        (supervisionPlan.docentes || []).forEach(teacher => {
            rows.push({ Docente: teacher.nombre, 'Fecha programada': teacher.fecha || '', Estado: teacher.estado || 'P', 'Fecha ejecutada': '', 'Tipo de registro': 'Actual' });
            (teacher.historial || []).forEach(item => rows.push({ Docente: teacher.nombre, 'Fecha programada': '', Estado: 'E', 'Fecha ejecutada': item.fecha, 'Tipo de registro': 'Historial' }));
        });
        const worksheet = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Docente: 'Sin docentes', 'Fecha programada': '', Estado: '', 'Fecha ejecutada': '', 'Tipo de registro': '' }]);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Plan Supervisión');
        XLSX.writeFile(workbook, `Plan_Supervision_${new Date().getFullYear()}.xlsx`);
    });
}

setupSupervisionPlan();
// --- GESTIÓN DE DATOS ---
function loadData() {
    const q = query(colRef, orderBy("Fecha de inicio", "asc"));
    onSnapshot(q, (snapshot) => {
        lastSnapshotData = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
        renderFromData(lastSnapshotData);
    });
}

function renderFromData(rawData) {
    try {
        const tbody = document.getElementById('publicTableBody'); 
        if (!tbody) return;
        tbody.innerHTML = '';

        // 1. Filtrado lógico integral
        const filtered = rawData.filter(d => {
            // --- LÓGICA DE FECHA CONDICIONAL ---
            // Determina qué fecha usar para los filtros de tiempo (inicio o fin)
            const fechaParaFiltrar = showFechaFinColumn ? d["Fecha de fin"] : d["Fecha de inicio"];

            // Filtro de Año
            if (currentYear !== "all" && (fechaParaFiltrar || "").split('-')[0] !== currentYear) return false;

            // Filtro de Mes
            if (currentMonth !== "all" && (fechaParaFiltrar || "").split('-')[1] !== currentMonth) return false;
            
            // Filtro de Docente
            if (currentDocente !== 'all') {
                const docStr = (d.Docente || '').toLowerCase();
                if (!docStr.includes(currentDocente.toLowerCase())) return false;
            }
            
            // Filtro de Programa (Selector)
            if (currentPrograma !== 'all' && (d.PROGRAMA || '').toLowerCase() !== currentPrograma.toLowerCase()) return false;

            // --- CORRECCIÓN: FILTRO MULTIPLE POR EMPRESA (CHECKBOXES) ---
            // Eliminamos 'currentEmpresa' para evitar conflictos
            if (selectedEmpresas.length > 0) {
                const empresaDoc = (d.EMPRESA || '').trim();
                if (!selectedEmpresas.includes(empresaDoc)) return false;
            }
            
            // Búsqueda por texto (Módulo o Programa)
            if (currentModuloQuery.trim() !== '') {
                const q = currentModuloQuery.toLowerCase();
                const mod = (d['MODULO-CURSO'] || '').toLowerCase();
                const prog = (d['PROGRAMA'] || '').toLowerCase();
                if (!mod.includes(q) && !prog.includes(q)) return false;
            }

            // Filtro por NRC
            if (currentNrcQuery.trim() !== '') {
                const qNrc = currentNrcQuery.toLowerCase();
                const nrcVal = (d.NRC || '').toLowerCase();
                if (!nrcVal.includes(qNrc)) return false;
            }

            // Filtro para ocultar cursos iniciados
            if (hideStartedCourses) {
                // Se basa en la fecha de inicio o fin dependiendo de la vista
                if (fechaParaFiltrar) {
                    const hoy = new Date().toISOString().split('T')[0];
                    if (fechaParaFiltrar < hoy) return false;
                }
            }

            // Nuevo filtro: Ocultar si no tiene fecha de fin cuando la columna está visible
            if (showFechaFinColumn && !fechaParaFiltrar) return false;

            return true;
        });

        currentFilteredData = filtered; // Guardamos en la variable global para exportar luego

        // 2. Actualización de UI y opciones de filtros
        window.proximosIds = filtered.slice(0, 3).map(d => d.id);
        populateFilterOptions(rawData);

        // 3. Agrupamiento por Programas
        const programasMap = {};
        const independientes = [];

        filtered.forEach(item => {
            // Asegúrate que TIPO sea exactamente igual a tu DB (MÓDULO o PROGRAMA)
            if (item.TIPO === "MÓDULO") { 
                if (!programasMap[item.PROGRAMA]) programasMap[item.PROGRAMA] = [];
                programasMap[item.PROGRAMA].push(item);
            } else {
                independientes.push(item);
            }
        });

        // 4. Crear bloques para ordenar globalmente
        const renderBlocks = [];

        Object.keys(programasMap).forEach(nombreProg => {
            const modulos = programasMap[nombreProg];

            const tieneModuloUno = modulos.some(m => (parseInt(m["Modulo Orden"]) || 0) === 1);

            if (!tieneModuloUno) {
                modulos.forEach(m => renderBlocks.push({ type: 'curso', data: m, date: m["Fecha de inicio"] || "9999-12-31" }));
                return;
            }

            const progId = nombreProg.replace(/\s+/g, '-').replace(/[^a-z0-9\-_]/gi, '').toLowerCase();
            
            // Ordenar módulos por fecha de inicio
            const modulosOrdenados = [...modulos].sort((a, b) => new Date(a["Fecha de inicio"]) - new Date(b["Fecha de inicio"]));
            const primerModulo = modulosOrdenados[0];
            
            renderBlocks.push({
                type: 'programa',
                nombreProg,
                progId,
                modulos: modulosOrdenados,
                primerModulo,
                date: primerModulo["Fecha de inicio"] || "9999-12-31",
                endDate: modulosOrdenados[modulosOrdenados.length - 1]["Fecha de fin"] || "9999-12-31"
            });
        });

        independientes.forEach(c => renderBlocks.push({ type: 'curso', data: c, date: c["Fecha de inicio"] || "9999-12-31" }));

        // 5. Ordenar bloques por fecha
        renderBlocks.sort((a, b) => {
            const valA = a.date === "9999-12-31" ? Infinity : new Date(a.date).getTime();
            const valB = b.date === "9999-12-31" ? Infinity : new Date(b.date).getTime();
            const valEndA = a.endDate === "9999-12-31" ? Infinity : new Date(a.endDate).getTime();
            const valEndB = b.endDate === "9999-12-31" ? Infinity : new Date(b.endDate).getTime();

            if (document.getElementById('btnSortFecha').classList.contains('active-sort')) {
                return sortDateAsc ? (valA - valB) : (valB - valA);
            }
            if (document.getElementById('btnSortFechaFin').classList.contains('active-sort')) {
                return sortDateEndAsc ? (valEndA - valEndB) : (valEndB - valA);
            }
            return sortDateAsc ? (valA - valB) : (valB - valA); // Default sort
        });

        // 6. Renderizado Final ordenado
        renderBlocks.forEach(block => {
            if (block.type === 'curso') {
                tbody.appendChild(createDataRow(block.data, 'curso-row-style'));
            } else {
                const { nombreProg, progId, modulos, primerModulo } = block;

            // Datos de cabecera de programa
            const codigoProg = primerModulo["f_CODIGO_PROGRAMA"] || primerModulo["PROGRAMA"] || 'Sin Código';
            const partObjetivoProg = parseInt(primerModulo["#Participantes Objetivo"]) || 0;
            const duracionTotal = modulos.reduce((acc, m) => acc + (parseInt(m["Duracion"] || m["Duración"]) || 0), 0);

            const trMaster = document.createElement('tr');
            trMaster.className = 'prog-master-row';
            trMaster.style.cursor = "pointer";
            trMaster.style.backgroundColor = "#f1f5f9"; 
            
            trMaster.innerHTML = `
                <td><strong>${primerModulo["Fecha de inicio"] || '-'}</strong></td>
                <td class="col-fecha-fin"><strong>${modulos[modulos.length - 1]["Fecha de fin"] || '-'}</strong></td>
                <td colspan="2">
                    <strong>📂 PROGRAMA: ${nombreProg}</strong><br>
                    <small style="color:#0ea5e9;">ID: ${codigoProg}</small>
                </td>
                <td style="text-align:center;">---</td>
                <td>${duracionTotal} hrs</td>
                <td style="font-size:10px;">${primerModulo["Horario"] || '-'}</td>
                <td style="text-align:center;">---</td>
                <td style="text-align:center;"><strong>${partObjetivoProg}</strong></td>
                <td style="text-align:center;">---</td> 
            `;

            trMaster.onclick = () => {
                const childRows = document.querySelectorAll(`.prog-child-${progId}`);
                childRows.forEach(row => row.classList.toggle('hidden-row'));
            };

            tbody.appendChild(trMaster);
            modulos.forEach(m => {
                tbody.appendChild(createDataRow(m, `prog-child-${progId} hidden-row child-row-style`));
            });
            }
        });

        // Ocultar/Mostrar la columna FECHA FIN según el estado
        document.querySelectorAll('.col-fecha-fin').forEach(el => {
            el.style.display = showFechaFinColumn ? 'table-cell' : 'none';
        });
        // Ocultar/Mostrar la columna FECHA INICIO según el estado
        document.querySelectorAll('.col-fecha-inicio').forEach(el => {
            el.style.display = showFechaFinColumn ? 'none' : 'table-cell';
        });


    } catch (err) {
        console.error('Error en renderFromData:', err);
    }
}

function createDataRow(d, customClass = '') {
    const tr = document.createElement('tr');
    const esProximo = typeof proximosIds !== 'undefined' && proximosIds.includes(d.id);
    tr.className = `${customClass} ${esProximo ? 'highlight-urgent' : ''}`;
    tr.style.cursor = "pointer";
    const nombreModuloCurso = d["MODULO-CURSO"] || d["PROGRAMA"] || "---";

    tr.innerHTML = `
        <td class="col-fecha-inicio">
            <strong>${d["Fecha de inicio"] || '--'}</strong>
            ${esProximo ? '<br><span class="badge-urgent">PRÓXIMO</span>' : ''}
        </td>
        <td class="col-fecha-fin" style="display: none;">
            <strong>${d["Fecha de fin"] || '--'}</strong>
        </td>
        <td style="color: #64748b; font-size: 0.85rem;">${d["PROGRAMA"] || 'CURSO INDEP.'}</td>
        <td><strong>${nombreModuloCurso}</strong></td>
        <td>${d["Docente"] || '--'}</td>
        <td>${d.Duracion || d.Duración || '--'} hrs</td>
        <td style="font-size:10px;">${d.Horario || '--'}</td>
        <td>
            ${d.NRC || '--'}
            ${userLogged ? `<br><button class="btn-nrc-info" onclick="event.stopPropagation(); window.showNrcDetails('${d.id}')">DATOS NRC</button> <button class="btn-nrc-info" onclick="event.stopPropagation(); window.createCourseEmail('${d.id}')">CORREO</button>` : ''}
        </td>
        <td style="text-align:center;">${d["#Participantes Objetivo"] || 0}</td>
        <td style="text-align:center;">${d["#Participantes Real Total"] || 0}</td>
    `;
    tr.onclick = () => openQuickEdit(d.id, d);
    return tr;
}

window.showNrcDetails = (id) => {
    const d = lastSnapshotData.find(item => item.id === id);
    if (!d) return;
    
    const docenteRaw = d.Docente || '';
    const dnisRaw = d.Docente_DNI || '';
    
    let ids = 'N/A';
    if (dnisRaw) {
        ids = dnisRaw;
    } else {
        ids = docenteRaw.split(',')
            .map(name => name.trim().toUpperCase())
            .map(name => teacherIdMap[name] || 'N/A')
            .join(', ');
    }

    const msg = `📋 DATOS TÉCNICOS NRC\n\n` +
                `• NRC: ${d.NRC || '---'}\n` +
                `• NRC SEMILLA: ${d["NRC Semilla"] || '---'}\n` +
                `• PRECIO SINFO: S/ ${d["Precio Sinfo"] || '0'}\n` +
                `• HORARIO: ${d.Horario || '---'}\n` +
                `• FECHA INICIO: ${d["Fecha de inicio"] || '---'}\n` +
                `• FECHA FIN: ${d["Fecha de fin"] || '---'}\n` +
                `• DOCENTE: ${docenteRaw || '---'}\n` +
                `• ID DOCENTE: ${ids}\n` +
                `• ATRIBUTO: ${d["Con atributo?_SSADETL"] || 'NO'}`;

    const modal = document.getElementById('nrcDetailsModal');
    const textArea = document.getElementById('nrcDetailsText');
    if (modal && textArea) {
        textArea.value = msg;
        modal.classList.remove('hidden');
    }
};

window.createCourseEmail = (id) => {
    const d = lastSnapshotData.find(item => item.id === id);
    if (!d) return;

    const whatsappStorageKey = `cttc-course-whatsapp:${id}`;
    let whatsappLink = '';
    try {
        whatsappLink = window.localStorage.getItem(whatsappStorageKey) || '';
    } catch (error) {
        console.error('No se pudo leer el link de WhatsApp guardado:', error);
    }

    if (!whatsappLink) {
        const enteredLink = window.prompt('Ingrese el link del grupo de WhatsApp:');
        if (enteredLink === null) return;
        whatsappLink = enteredLink.trim();
        if (!whatsappLink) {
            alert('Debe ingresar el link del grupo de WhatsApp.');
            return;
        }

        try {
            window.localStorage.setItem(whatsappStorageKey, whatsappLink);
        } catch (error) {
            console.error('No se pudo guardar el link de WhatsApp en este navegador:', error);
            alert('No se pudo recordar el link en este navegador. Se usará para este correo, pero podría solicitarse nuevamente.');
        }
    }

    const courseName = d["MODULO-CURSO"] || d["PROGRAMA"] || 'Curso';
    const nrc = d.NRC || '---';
    const courseDates = `${d["Fecha de inicio"] || '---'} / ${d["Fecha de fin"] || '---'}`;
    const courseDuration = d.Duracion || d["Duración"] || '---';
    const courseSchedule = d.Horario || '---';
    const courseModality = d["MODALIDAD MÓDULO"] || d["MODALIDAD PROGRAMA"] || '---';
    const teachers = d.Docente || '---';
    const subject = `SENATI_CTTC | Recordatorio de inicio: ${courseName} NRC ${nrc}`;
    const body = `¡Hola! 👋

Recibe una cordial bienvenida al curso ${courseName} NRC ${nrc}📚✨ que el Centro Tecnológico de Textiles y Confecciones de SENATI imparte en la plataforma Blackboard.

FECHA DE INICIO / FIN: ${d["Fecha de inicio"] || '---'} / ${d["Fecha de fin"] || '---'}
HORARIO: ${d.Horario || '---'}
MODALIDAD: ${d["MODALIDAD MÓDULO"] || d["MODALIDAD PROGRAMA"] || '---'}
DOCENTES: ${d.Docente || '---'}

Agradecemos la confianza y compromiso de todos los que integramos este proyecto educativo y esperamos con optimismo cumplir con nuevos objetivos y metas orientadas hacia una capacitación íntegra, generando aprendizajes significativos y reflexivos. 🎓💡

Para poder ingresar a sus clases sincrónicas debe revisar lo siguiente:

1. 📧 Bandeja de entrada: Revisar su bandeja de correo electrónico. Si su matrícula se ha procesado con éxito y su correo electrónico es correcto, debe haberle llegado un mensaje desde NOTIFICACIÓN con el tema: Bienvenido a SENATI 202600. En este mensaje se detallan todas sus credenciales de acceso (correo del alumno, ID, contraseñas) y tutoriales. También revisar su spam. 📥

Si no le ha llegado este correo de bienvenida con sus credenciales, puede registrar su incidencia en este formulario:
https://forms.gle/BFQhNAkH2rFSc6fk6

Asegúrese de que el correo electrónico de contacto sea su correo personal, esté habilitado para recibir mensajes y tenga suficiente espacio disponible. Este será el medio para enviar comunicaciones oficiales. Si es alumno continuador, el curso debe ser visible en Blackboard 2 días antes del inicio programado. 🗓️

2. 📱 WhatsApp: Agregarse a este grupo de WhatsApp para recibir notificaciones (importante):
${whatsappLink}

3. 🎥 Inducción: Revisar la inducción de 15 minutos para gestionar su acceso a las clases de SENATI (muy importante para alumnos nuevos):
https://drive.google.com/drive/folders/1Jx3vVjQuWmC1welRy3WualcnzWSCOSs1?usp=drive_link
⏳

4. 📖 Tutorial: Revisar el siguiente tutorial básico:
https://drive.google.com/file/d/1eRxYWsSLDCgSqpvUOVQcfu2-E6N_phEV/view?usp=sharing

📝 CALIFICACIÓN FINAL: Foro/Participación + Examen final (ambos ubicados en la plataforma Blackboard). 📊 Se considera asistencia y participación según lo indique el docente. 🙋‍♂️🙋‍♀️

⚠️ IMPORTANTE:

1. 🎥 Grabaciones: Las grabaciones solo están disponibles en el chat de Teams para visualizar hasta 02 días después de la finalización del curso. ⏱️

2. ❌ Inasistencias: Los alumnos que excedan el veinte por ciento (20%) de inasistencias quedarán automáticamente desaprobados. Las justificaciones por falta o tardanza deben ser dirigidas al docente (vía correo electrónico institucional) con copia al personal administrativo:
programas-cttc@senati.edu.pe ✉️

3. ⏰ Entregas y plazos: Considerar que la fecha límite de entrega de trabajos, tareas y/o examen final lo informará el docente. Solo se tiene 24 horas después de esa fecha límite para presentar justificaciones y así poder enviar sus tareas, trabajo y/o examen final; después de ese tiempo cualquier tipo de justificación no será atendida. ⏳

4. 📜 Encuesta y Certificados: La encuesta y los certificados del curso se emiten de forma virtual mediante la plataforma SINFO bajo el siguiente procedimiento:
https://drive.google.com/file/d/1aLk3qaGQrjFE6_njUtB_7TgwAc7vYtxv/view?usp=drive_link
(Para acceder al certificado, debe estar validado su correo y celular en SINFO). ✅

Reciba un cordial saludo.`;

    const whatsappSummary = `👗 ¡Bienvenido al curso ${courseName} (NRC ${nrc})! 📚✨
Iniciamos en Blackboard con el CTTC de SENATI 🎓. Toma en cuenta lo esencial:

📅 Fechas: ${courseDates}
⏱️ Duración: ${courseDuration}${courseDuration === '---' ? '' : ' horas'}
🕒 Horario: ${courseSchedule}
💻 Modalidad: ${courseModality}
👩‍🏫 Docentes: ${teachers}

📧 Accesos: Revisa tu correo (y spam) con el asunto "Bienvenido a SENATI 202600". Si no llegó, repórtalo aquí: https://forms.gle/BFQhNAkH2rFSc6fk6
📱 WhatsApp: Únete al grupo oficial 👉 ${whatsappLink}
🎥 Guías: Mira la inducción de 15 min (https://drive.google.com/drive/folders/1Jx3vVjQuWmC1welRy3WualcnzWSCOSs1?usp=drive_link) y el tutorial (https://drive.google.com/file/d/1eRxYWsSLDCgSqpvUOVQcfu2-E6N_phEV/view?usp=sharing).

📌 Claves del curso:
📝 Nota final: Foro/Participación + Examen final en Blackboard.
❌ Asistencia: Más del 20 % de faltas desaprueba (justifica al docente con copia a programas-cttc@senati.edu.pe).
⏱️ Grabaciones: Disponibles en Teams solo 2 días tras acabar el curso.
⏳ Plazos: Máximo 24 h después de la fecha límite para justificar entregas.
📜 Certificado: Valida tu correo y celular en SINFO para la encuesta y descarga 👉 https://drive.google.com/file/d/1aLk3qaGQrjFE6_njUtB_7TgwAc7vYtxv/view?usp=drive_link

¡Éxitos en clases! 🚀🧵 #SENATI #CTTCSENATI`;

    const modal = document.getElementById('courseEmailModal');
    const subjectInput = document.getElementById('courseEmailSubject');
    const bodyTextArea = document.getElementById('courseEmailBody');
    const summaryTextArea = document.getElementById('courseWhatsAppSummary');
    if (!modal || !subjectInput || !bodyTextArea || !summaryTextArea) {
        alert('No se pudo mostrar el correo generado.');
        return;
    }

    subjectInput.value = subject;
    bodyTextArea.value = body;
    summaryTextArea.value = whatsappSummary;
    modal.classList.remove('hidden');
};

// --- GESTIÓN DE FILTROS ---
function populateFilterOptions(rawData) {
    const docentesSet = new Set();
    const programasSet = new Set();
    const empresasSet = new Set();
    const yearsSet = new Set();

    rawData.forEach(d => {
        if (d.Docente) d.Docente.split(',').map(s => s.trim()).forEach(s => { if (s) docentesSet.add(s); });
        if (d.PROGRAMA) programasSet.add(d.PROGRAMA);
        if (d.EMPRESA) empresasSet.add(d.EMPRESA);
        if (d["Fecha de inicio"]) {
            const y = d["Fecha de inicio"].split('-')[0];
            if (y) yearsSet.add(y);
        }
    });

    const ySel = document.getElementById('yearFilter');
    if (ySel) {
        const val = ySel.value || 'all';
        ySel.innerHTML = '<option value="all">Todos los años</option>' + 
            Array.from(yearsSet).sort().reverse().map(y => `<option value="${y}">${y}</option>`).join('');
        ySel.value = (val === 'all' || Array.from(yearsSet).includes(val)) ? val : 'all';
    }

    // Filtros de Docente y Programa (Selectores estándar)
    const dSel = document.getElementById('docenteFilter');
    if (dSel) {
        const val = dSel.value || 'all';
        dSel.innerHTML = '<option value="all">Todos los docentes</option>' + 
            Array.from(docentesSet).sort().map(d => `<option value="${d}">${d}</option>`).join('');
        dSel.value = Array.from(docentesSet).includes(val) ? val : 'all';
    }

    const pSel = document.getElementById('programaFilter');
    if (pSel) {
        const val = pSel.value || 'all';
        pSel.innerHTML = '<option value="all">Todos los programas</option>' + 
            Array.from(programasSet).sort().map(p => `<option value="${p}">${p}</option>`).join('');
        pSel.value = Array.from(programasSet).includes(val) ? val : 'all';
    }

    // --- LÓGICA DE DESPLEGABLE: Checkboxes para Empresa ---
    const container = document.getElementById('empresaCheckboxContainer');
    const summaryText = document.getElementById('empresaSummaryText');
    
    if (container) {
        // Actualizar el texto dinámico del desplegable
        if (summaryText) {
            summaryText.textContent = selectedEmpresas.length > 0 
                ? `${selectedEmpresas.length} seleccionada(s)` 
                : "Seleccionar Empresas";
        }

        // Generar el HTML de las casillas con estilo mejorado para lista
        container.innerHTML = Array.from(empresasSet).sort().map(e => `
            <label style="display:flex; align-items:center; gap:8px; padding:6px; cursor:pointer; font-size:0.85rem; border-radius:4px; transition: background 0.2s;">
                <input type="checkbox" class="empresa-ck" value="${e}" ${selectedEmpresas.includes(e) ? 'checked' : ''}>
                <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${e}</span>
            </label>
        `).join('');

        // Eventos para las casillas
        document.querySelectorAll('.empresa-ck').forEach(ck => {
            ck.onchange = (e) => {
                e.stopPropagation(); // Evita cierres accidentales en algunos navegadores
                const val = ck.value;
                if (ck.checked) {
                    if (!selectedEmpresas.includes(val)) selectedEmpresas.push(val);
                } else {
                    selectedEmpresas = selectedEmpresas.filter(item => item !== val);
                }
                renderFromData(lastSnapshotData); // Ejecutar el filtrado y actualizar texto
            };
        });
    }
}



// --- MODAL DE EDICIÓN RÁPIDA ---
function openQuickEdit(id, data) {
    selectedDocId = id;
    const modal = document.getElementById('quickEditModal');
    document.getElementById('courseNameTitle').textContent = data["MODULO-CURSO"] || data["PROGRAMA"] || "Sin nombre";

    // Store prices for calculations
    currentPrecioSinfo = parseFloat(data["Precio Sinfo"] || 0);
    // Si los precios con descuento no existen en la base de datos, los calculamos al vuelo
    currentPrecioSinfo20Desc = parseFloat(data["Precio Sinfo - 20% Desc."] || (currentPrecioSinfo * 0.80));
    currentPrecioSinfo25Desc = parseFloat(data["Precio Sinfo - 25% Desc."] || (currentPrecioSinfo * 0.75));

    // Cargar NRC
    const nrcInput = document.getElementById('q_NRC');
    if (nrcInput) nrcInput.value = data.NRC || "";
    const nrcSemillaInput = document.getElementById('q_NRC_Semilla');
    if (nrcSemillaInput) nrcSemillaInput.value = data["NRC Semilla"] || "";

    let sumaActual = 0;
    CAMPOS_MODAL.forEach(campo => {
        const idInput = `q_${campo.replace(/ /g, "_")}`;
        const inputEl = document.getElementById(idInput);
        if (inputEl) {
            const valor = parseInt(data[campo] || data[campo.replace(/_/g, " ")] || 0);
            inputEl.value = valor;
            sumaActual += valor;
        }
    });

    // Populate price options for PAGO PROG. and PAGO CURSO
    const populatePriceOptions = (field, selectedOption) => {
        const selectEl = document.getElementById(`q_${field}_Price_Option`);
        if (selectEl) {
            selectEl.innerHTML = `
                <option value="sinfo">S/ ${currentPrecioSinfo.toFixed(2)} (Sinfo)</option>
                <option value="20_desc">S/ ${currentPrecioSinfo20Desc.toFixed(2)} (20% Desc.)</option>
                <option value="25_desc">S/ ${currentPrecioSinfo25Desc.toFixed(2)} (25% Desc.)</option>
            `;
            selectEl.value = selectedOption || 'sinfo';
        }
    };

    populatePriceOptions('Part_Pago_Programa', data.Part_Pago_Programa_Price_Option);
    populatePriceOptions('Part_Pago_Curso', data.Part_Pago_Curso_Price_Option);


    document.getElementById('q_Total_Calculado').textContent = sumaActual; // Mantenemos la suma de participantes

    // --- POBLAR HOJA DE ESPECIFICACIONES (NUEVO PANEL) ---
    const hojaContent = document.getElementById('hojaEspecificacionesContent');
    if (!defaultHojaHTML && hojaContent) {
        defaultHojaHTML = hojaContent.innerHTML;
    }
    if (hojaContent && defaultHojaHTML) {
        hojaContent.innerHTML = defaultHojaHTML;
    }

    const editableFields = document.querySelectorAll('#hojaEspecificacionesContent .editable-field');
    const checkboxes = document.querySelectorAll('#hojaEspecificacionesContent input[type="checkbox"]');

    if (data.hojaData) {
        if (data.hojaData.textos) {
            editableFields.forEach((el, i) => {
                if (data.hojaData.textos[i] !== undefined) el.innerHTML = data.hojaData.textos[i];
            });
        }
        if (data.hojaData.checks) {
            checkboxes.forEach((el, i) => {
                if (data.hojaData.checks[i] !== undefined) el.checked = data.hojaData.checks[i];
            });
        }
    }

    editableFields.forEach(el => el.setAttribute('contenteditable', userLogged ? 'true' : 'false'));
    checkboxes.forEach(el => el.disabled = !userLogged);

    const elHojaCurso = document.getElementById('hoja_curso');
    if (elHojaCurso) {
        elHojaCurso.textContent = data["MODULO-CURSO"] || data["PROGRAMA"] || "---";
        document.getElementById('hoja_nrc').textContent = data.NRC || "---";
        
        const totalParts = data["#Participantes Objetivo"] || data["#Participantes Real Total"] || "15";
        document.getElementById('hoja_participantes').textContent = totalParts;
        document.getElementById('hoja_aula_cap').textContent = totalParts;
        
        document.getElementById('hoja_duracion').textContent = data.Duracion || data.Duración || "0";
        
        const parseDateStr = (dateStr) => {
            if(!dateStr) return '---';
            const parts = dateStr.split('-');
            if(parts.length !== 3) return dateStr;
            const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
            return `${parts[2]} de ${months[parseInt(parts[1])-1]}`;
        };
        
        document.getElementById('hoja_inicio').textContent = parseDateStr(data["Fecha de inicio"]);
        document.getElementById('hoja_fin').textContent = parseDateStr(data["Fecha de fin"]);
        document.getElementById('hoja_anio').textContent = data["Fecha de inicio"] ? data["Fecha de inicio"].split('-')[0] : '2026';
        
        let frecuencia = "---";
        let horarioTexto = "---";
        if (data.Horario) {
            const match = data.Horario.match(/:\s*(.*?)\s*\((.*?)\)/);
            if (match) {
                frecuencia = match[1].replace(/-/g, ', ');
                horarioTexto = match[2];
            } else {
                frecuencia = data.Horario;
                horarioTexto = "Según frecuencia";
            }
        }
        document.getElementById('hoja_frecuencia').textContent = frecuencia;
        document.getElementById('hoja_horario').textContent = horarioTexto;
        document.getElementById('hoja_docente').textContent = data.Docente || "---";
        
        const today = new Date();
        const todayStr = `${today.getDate()}/${today.getMonth()+1}/${today.getFullYear()}`;
        document.querySelectorAll('.hoja_hoy').forEach(el => el.textContent = todayStr);

        // Poblar Checklist
        const chkTitle = document.getElementById('checklist_title');
        if (chkTitle) {
            chkTitle.textContent = `${data["MODULO-CURSO"] || data["PROGRAMA"] || "---"} / NRC: ${data.NRC || "---"}`;
        }

        // Habilitar la descarga en PDF
        const btnPdf = document.getElementById('btnDownloadSpecPDF');
        if (btnPdf) {
            btnPdf.onclick = () => {
                const element = document.getElementById('hojaEspecificacionesContent');
                const opt = {
                    margin:       0.3,
                    filename:     `Hoja_Especificaciones_NRC_${data.NRC || 'Curso'}.pdf`,
                    image:        { type: 'jpeg', quality: 0.98 },
                    html2canvas:  { scale: 2, useCORS: true },
                    jsPDF:        { unit: 'in', format: 'a4', orientation: 'portrait' },
                    pagebreak:    { mode: ['css', 'legacy'] }
                };
                if (typeof html2pdf !== 'undefined') html2pdf().set(opt).from(element).save();
                else alert("Librería PDF cargando. Espere un momento.");
            };
        }
    }
    // -----------------------------------------------------

    const adminActions = document.getElementById('modalAdminActions');
    const inputs = modal.querySelectorAll('.q-input');
    
    inputs.forEach(i => i.disabled = !userLogged);
    if (adminActions) userLogged ? adminActions.classList.remove('hidden') : adminActions.classList.add('hidden');

    modal.classList.remove('hidden');
}

// Inicializar eventos de inputs del modal para suma en tiempo real
CAMPOS_MODAL.forEach(campo => {
    const idInput = `q_${campo.replace(/ /g, "_")}`;
    const el = document.getElementById(idInput);
    if (el) {
        el.addEventListener('input', () => {
            let nuevoTotal = 0;
            CAMPOS_MODAL.forEach(c => {
                const idC = `q_${c.replace(/ /g, "_")}`;
                nuevoTotal += parseInt(document.getElementById(idC).value || 0);
            });
            document.getElementById('q_Total_Calculado').textContent = nuevoTotal;
        });
    }
});


const btnSaveQuick = document.getElementById('btnSaveQuick');
if (btnSaveQuick) {
    btnSaveQuick.onclick = async () => {
        if (!userLogged || !selectedDocId) return;

        const updates = {};
        let totalReal = 0;

        // Capturar NRC
        const nrcInput = document.getElementById('q_NRC');
        if (nrcInput) updates["NRC"] = nrcInput.value;
        const nrcSemillaInput = document.getElementById('q_NRC_Semilla');
        if (nrcSemillaInput) updates["NRC Semilla"] = nrcSemillaInput.value;

        // Itera sobre cada campo para capturar el valor numérico
        CAMPOS_MODAL.forEach(campo => {
            const inputId = `q_${campo}`; // Coincide con el ID en index.html
            const el = document.getElementById(inputId);
            
            if (el) {
                const val = parseInt(el.value || 0);
                // Se guarda en la DB usando el nombre exacto del campo (ej: Part_Programa)
                updates[campo] = val; 
                totalReal += val;

                // Guardar la opción de precio seleccionada
                if (campo === "Part_Pago_Programa" || campo === "Part_Pago_Curso") {
                    const priceOptionId = `q_${campo}_Price_Option`;
                    updates[`${campo}_Price_Option`] = document.getElementById(priceOptionId)?.value || 'sinfo';
                }
            }
        });

        // Actualiza también el total sumado automáticamente
        updates["#Participantes Real Total"] = totalReal;

        // Capturar estado de Hoja de Especificaciones
        const hojaData = {
            textos: Array.from(document.querySelectorAll('#hojaEspecificacionesContent .editable-field')).map(el => el.innerHTML),
            checks: Array.from(document.querySelectorAll('#hojaEspecificacionesContent input[type="checkbox"]')).map(el => el.checked)
        };
        updates["hojaData"] = hojaData;

        try {
            // Actualización atómica en Firebase Firestore
            await updateDoc(doc(db, "programaciones", selectedDocId), updates);
            closeModal();
            alert("✅ Cantidades actualizadas correctamente en la base de datos.");
        } catch (e) {
            console.error("Error al actualizar:", e);
            alert("Error: No se pudo guardar en la base de datos.");
        }
    };
}
const closeModal = () => { 
    document.getElementById('quickEditModal').classList.add('hidden'); 
    selectedDocId = null; 
};

document.getElementById('btnCloseModal').onclick = closeModal;

// Eventos de Filtros
document.getElementById('yearFilter').onchange = (e) => { currentYear = e.target.value; renderFromData(lastSnapshotData); };
document.getElementById('monthFilter').onchange = (e) => { currentMonth = e.target.value; renderFromData(lastSnapshotData); };
document.getElementById('docenteFilter').onchange = (e) => { currentDocente = e.target.value; renderFromData(lastSnapshotData); };
document.getElementById('programaFilter').onchange = (e) => { currentPrograma = e.target.value; renderFromData(lastSnapshotData); };
document.getElementById('moduloFilter').oninput = (e) => { currentModuloQuery = e.target.value; renderFromData(lastSnapshotData); };
document.getElementById('hideStartedFilter').onchange = (e) => { hideStartedCourses = e.target.checked; renderFromData(lastSnapshotData); };
const nrcFilterInput = document.getElementById('nrcFilterInput'); if (nrcFilterInput) { nrcFilterInput.oninput = (e) => { currentNrcQuery = e.target.value; renderFromData(lastSnapshotData); }; }

// Evento para el nuevo botón de Fecha Fin
const btnToggleFechaFin = document.getElementById('btnToggleFechaFin');
if (btnToggleFechaFin) {
    btnToggleFechaFin.onclick = () => {
        showFechaFinColumn = !showFechaFinColumn;
        btnToggleFechaFin.textContent = showFechaFinColumn ? 'Activar Fecha Inicio' : 'Activar Fecha Fin';
        btnToggleFechaFin.style.backgroundColor = showFechaFinColumn ? '#10b981' : '#f59e0b';
        
        // Intercambiar visibilidad de columnas
        document.getElementById('btnSortFecha').style.display = showFechaFinColumn ? 'none' : 'table-cell';
        document.getElementById('thFechaFin').style.display = showFechaFinColumn ? 'table-cell' : 'none';

        renderFromData(lastSnapshotData);
    };
}

// Evento para ordenar por fecha desde el encabezado de tabla
const btnSortFecha = document.getElementById('btnSortFecha');
if (btnSortFecha) {
    btnSortFecha.classList.add('active-sort'); // Activo por defecto
    btnSortFecha.onclick = () => {
        sortDateAsc = !sortDateAsc;
        document.getElementById('sortIconDate').textContent = sortDateAsc ? '🔼' : '🔽';
        document.getElementById('btnSortFechaFin').classList.remove('active-sort');
        btnSortFecha.classList.add('active-sort');
        renderFromData(lastSnapshotData);
    };
}

const btnSortFechaFin = document.getElementById('btnSortFechaFin');
if (btnSortFechaFin) {
    btnSortFechaFin.onclick = () => {
        sortDateEndAsc = !sortDateEndAsc;
        document.getElementById('sortIconDateEnd').textContent = sortDateEndAsc ? '🔼' : '🔽';
        document.getElementById('btnSortFecha').classList.remove('active-sort');
        btnSortFechaFin.classList.add('active-sort');
        renderFromData(lastSnapshotData);
    };
}

// Eventos para el modal de detalles NRC
document.getElementById('btnCloseNrcModal').onclick = () => {
    document.getElementById('nrcDetailsModal').classList.add('hidden');
};

document.getElementById('btnCopyNrcModal').onclick = () => {
    const textArea = document.getElementById('nrcDetailsText');
    navigator.clipboard.writeText(textArea.value).then(() => {
        alert("✅ ¡Información completa copiada al portapapeles!");
    });
};

const courseEmailModal = document.getElementById('courseEmailModal');
const closeCourseEmailModal = () => courseEmailModal.classList.add('hidden');
document.getElementById('btnCloseCourseEmail').onclick = closeCourseEmailModal;
courseEmailModal.onclick = (event) => {
    if (event.target === courseEmailModal) closeCourseEmailModal();
};

document.getElementById('btnCopyCourseEmail').onclick = async () => {
    const subject = document.getElementById('courseEmailSubject').value;
    const body = document.getElementById('courseEmailBody').value;
    try {
        await navigator.clipboard.writeText(`Asunto: ${subject}\n\n${body}`);
        alert('✅ Asunto y contenido copiados al portapapeles.');
    } catch (error) {
        console.error('Error al copiar el correo:', error);
        alert('No se pudo copiar automáticamente. Puede seleccionar y copiar el asunto y el contenido desde esta ventana.');
    }
};

document.getElementById('btnOpenCourseEmail').onclick = () => {
    const subject = document.getElementById('courseEmailSubject').value;
    const body = document.getElementById('courseEmailBody').value;
    window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
};

document.getElementById('btnCopyWhatsAppSummary').onclick = async () => {
    const summary = document.getElementById('courseWhatsAppSummary').value;
    try {
        await navigator.clipboard.writeText(summary);
        alert('✅ Resumen copiado. Ya puedes pegarlo en el grupo de WhatsApp.');
    } catch (error) {
        console.error('Error al copiar el resumen para WhatsApp:', error);
        alert('No se pudo copiar automáticamente. Selecciona y copia el resumen desde esta ventana.');
    }
};

// --- EVENTO PARA EXPORTAR VISTA PÚBLICA A EXCEL ---
const btnExportPublicExcel = document.getElementById('btnExportPublicExcel');
if (btnExportPublicExcel) {
    btnExportPublicExcel.onclick = () => {
        if (typeof XLSX === 'undefined') {
            alert("La librería de Excel está cargando. Espere un momento.");
            return;
        }
        if (!currentFilteredData || currentFilteredData.length === 0) {
            alert("No hay datos para exportar con los filtros actuales.");
            return;
        }
        
        // Mapeamos los datos al formato que se visualizará en el Excel
        const dataToExport = currentFilteredData.map(d => ({
            "Fecha de Inicio": d["Fecha de inicio"] || "",
            "Programa": d["PROGRAMA"] || "CURSO INDEP.",
            "EMPRESA": d["EMPRESA"] || "",
            "Módulo / Curso": d["MODULO-CURSO"] || d["PROGRAMA"] || "",
            "MAT-CUR": d["MAT-CUR"] || "",
            "NRC Semilla": d["NRC Semilla"] || "",
            "Docente": d["Docente"] || "",
            "Duración (hrs)": d["Duracion"] || d["Duración"] || 0,
            "PRECIO SINFO": d["Precio Sinfo"] || 0,
            "Horario": d["Horario"] || "",
            "NRC": d["NRC"] || "",
            "Part. Objetivo": d["#Participantes Objetivo"] || 0,
            "Part. Real": d["#Participantes Real Total"] || 0
        }));

        const ws = XLSX.utils.json_to_sheet(dataToExport);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Datos Filtrados");
        XLSX.writeFile(wb, "Programacion_Academica_Filtrada.xlsx");
    };
}

// Cerrar modal al clickear fuera
window.onclick = (e) => {
    const modal = document.getElementById('quickEditModal');
    if (e.target === modal) closeModal();
};