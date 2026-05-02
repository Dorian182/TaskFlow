/**
 * =====================================================
 * TASKFLOW — script.js
 * Arquitectura modular en IIFE para encapsulación.
 *
 * Módulos internos:
 *  · Config      — Constantes globales
 *  · Storage     — Capa de persistencia abstracta (PWA/API-ready)
 *  · TaskFactory — Modelo de datos
 *  · State       — Estado centralizado
 *  · Selectors   — Datos derivados (sin mutación)
 *  · Actions     — Única vía para mutar el estado
 *  · DOM         — Referencias al DOM (cache)
 *  · Render      — Motor de renderizado
 *  · Modal       — Componente modal reutilizable
 *  · Toast       — Sistema de notificaciones
 *  · Theme       — Gestión de tema claro/oscuro
 *  · Events      — Binding de eventos globales
 *  · App         — Inicialización y API pública
 *
 * Para migrar a React: Actions → hooks/store, Render → JSX components
 * Para migrar a PWA:   agregar service-worker.js y manifest.json
 * Para migrar a API:   reemplazar Storage con llamadas fetch()
 * =====================================================
 */

const TaskFlow = (function () {
  'use strict';


  /* ===================================================
     1. CONFIG — Constantes de configuración
     =================================================== */
  const Config = {
    STORAGE_KEYS: {
      TASKS: 'taskflow:tasks:v2',  // Versionado para migraciones futuras
      THEME: 'taskflow:theme:v1',
    },
    TOAST_DURATION:  2400,  // ms hasta que desaparece el toast
    ANIMATION_OUT:    250,  // ms de animación de salida
    MAX_TASK_LENGTH:  200,  // caracteres máximos por tarea
    EMPTY_STATES: {
      all:       { icon: '📋', title: 'Todo en orden', sub: 'Agregá tu primera tarea usando el campo de arriba.' },
      pending:   { icon: '🎯', title: 'Sin pendientes', sub: '¡Impresionante! No tenés tareas pendientes por el momento.' },
      completed: { icon: '✨', title: 'Nada completado aún', sub: 'Completá alguna tarea para verla acá.' },
    },
  };


  /* ===================================================
     2. STORAGE — Capa de persistencia abstracción
     Para conectar a una API: reemplazar los métodos
     con fetch() o axios() y hacer los métodos async.
     Para PWA offline: agregar sync con Service Worker.
     =================================================== */
  const Storage = {
    /** Guarda el array de tareas en localStorage */
    saveTasks(tasks) {
      try {
        localStorage.setItem(Config.STORAGE_KEYS.TASKS, JSON.stringify(tasks));
      } catch (err) {
        console.warn('[TaskFlow] No se pudo guardar en localStorage:', err);
      }
    },

    /** Carga las tareas desde localStorage */
    loadTasks() {
      try {
        const raw = localStorage.getItem(Config.STORAGE_KEYS.TASKS);
        return raw ? JSON.parse(raw) : [];
      } catch (err) {
        console.warn('[TaskFlow] Error al cargar tareas:', err);
        return [];
      }
    },

    /** Guarda la preferencia de tema */
    saveTheme(theme) {
      try { localStorage.setItem(Config.STORAGE_KEYS.THEME, theme); } catch {}
    },

    /** Carga la preferencia de tema guardada */
    loadTheme() {
      try { return localStorage.getItem(Config.STORAGE_KEYS.THEME) || null; } catch { return null; }
    },
  };


  /* ===================================================
     3. TASKFACTORY — Modelo de datos
     Estructura escalable: añadir campos sin romper
     tareas existentes (priority, tags, dueDate, etc.)
     =================================================== */

  /**
   * Crea un objeto Task con valores por defecto.
   * @param {string} text — Texto de la tarea
   * @returns {Object} Nuevo objeto Task
   */
  function createTask(text) {
    return {
      id:          `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text:        sanitize(text.trim()),
      completed:   false,
      createdAt:   new Date().toISOString(),
      updatedAt:   new Date().toISOString(),
      // Campos para futuras versiones:
      // priority: 'normal',   // 'low' | 'normal' | 'high'
      // tags: [],
      // dueDate: null,
    };
  }


  /* ===================================================
     4. STATE — Estado centralizado (single source of truth)
     Para escalar: reemplazar con Redux, Zustand o Pinia.
     =================================================== */
  const State = {
    tasks:         [],        // Array<Task>
    filter:        'all',     // 'all' | 'pending' | 'completed'
    theme:         'light',   // 'light' | 'dark'
    pendingDelete: null,      // ID de tarea pendiente de confirmación
  };


  /* ===================================================
     5. SELECTORS — Datos derivados (sin mutación)
     Los selectores NUNCA mutan el estado.
     =================================================== */
  const Selectors = {
    /** Devuelve las tareas según el filtro activo */
    getFilteredTasks() {
      switch (State.filter) {
        case 'pending':   return State.tasks.filter(t => !t.completed);
        case 'completed': return State.tasks.filter(t => t.completed);
        default:          return [...State.tasks];
      }
    },

    countAll()       { return State.tasks.length; },
    countPending()   { return State.tasks.filter(t => !t.completed).length; },
    countCompleted() { return State.tasks.filter(t => t.completed).length; },

    /** Busca una tarea por ID */
    findById(id) { return State.tasks.find(t => t.id === id) || null; },
  };


  /* ===================================================
     6. ACTIONS — Única vía para mutar el estado
     Patrón: acción → mutar State → persistir → re-render
     Para escalar: dispatch(action) → reducer → store
     =================================================== */
  const Actions = {
    /**
     * Agrega una nueva tarea.
     * @param {string} text
     * @returns {Object|null} La tarea creada, o null si el texto es inválido
     */
    addTask(text) {
      if (!text || !text.trim()) return null;
      const task = createTask(text);
      State.tasks.unshift(task);  // más reciente primero
      Storage.saveTasks(State.tasks);
      return task;
    },

    /**
     * Alterna el estado completado de una tarea.
     * @param {string} id
     * @returns {Object|null} La tarea actualizada
     */
    toggleTask(id) {
      const task = Selectors.findById(id);
      if (!task) return null;
      task.completed = !task.completed;
      task.updatedAt = new Date().toISOString();
      Storage.saveTasks(State.tasks);
      return task;
    },

    /**
     * Elimina una tarea por ID.
     * @param {string} id
     * @returns {boolean}
     */
    deleteTask(id) {
      const index = State.tasks.findIndex(t => t.id === id);
      if (index === -1) return false;
      State.tasks.splice(index, 1);
      Storage.saveTasks(State.tasks);
      return true;
    },

    /**
     * Actualiza el texto de una tarea.
     * @param {string} id
     * @param {string} newText
     * @returns {boolean}
     */
    editTask(id, newText) {
      if (!newText || !newText.trim()) return false;
      const task = Selectors.findById(id);
      if (!task) return false;
      task.text = sanitize(newText.trim());
      task.updatedAt = new Date().toISOString();
      Storage.saveTasks(State.tasks);
      return true;
    },

    /** Cambia el filtro activo */
    setFilter(filter) { State.filter = filter; },

    /** Cambia el tema y lo persiste */
    setTheme(theme) {
      State.theme = theme;
      Storage.saveTheme(theme);
    },
  };


  /* ===================================================
     7. DOM — Cache de referencias al DOM
     Centralizar querySelector evita múltiples búsquedas.
     =================================================== */
  const DOM = {
    taskInput:      () => document.getElementById('taskInput'),
    addBtn:         () => document.getElementById('addBtn'),
    taskList:       () => document.getElementById('taskList'),
    heroSub:        () => document.getElementById('heroSub'),
    pendingBadge:   () => document.getElementById('pendingBadge'),
    themeToggle:    () => document.getElementById('themeToggle'),
    filterPills:    () => document.querySelectorAll('.filter-pill'),
    countAll:       () => document.getElementById('countAll'),
    countPending:   () => document.getElementById('countPending'),
    countCompleted: () => document.getElementById('countCompleted'),
    toastContainer: () => document.getElementById('toastContainer'),
    deleteModal:    () => document.getElementById('deleteModal'),
    modalDesc:      () => document.getElementById('modalDesc'),
    modalConfirm:   () => document.getElementById('modalConfirm'),
    modalCancel:    () => document.getElementById('modalCancel'),
  };


  /* ===================================================
     8. UTILITIES — Funciones de apoyo
     =================================================== */

  /**
   * Escapa HTML para prevenir XSS.
   * @param {string} str
   * @returns {string}
   */
  function sanitize(str) {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(str).replace(/[&<>"']/g, ch => map[ch]);
  }

  /**
   * Formatea una fecha ISO a string legible en español (AR).
   * @param {string} isoString
   * @returns {string}
   */
  function formatDate(isoString) {
    try {
      return new Date(isoString).toLocaleDateString('es-AR', {
        day: 'numeric', month: 'short',
      });
    } catch { return ''; }
  }


  /* ===================================================
     9. TOAST — Notificaciones no intrusivas
     =================================================== */
  const Toast = {
    /** Muestra un toast con el mensaje dado */
    show(message) {
      const container = DOM.toastContainer();
      const el = document.createElement('div');
      el.className = 'toast';
      el.textContent = message;
      el.setAttribute('role', 'status');
      container.appendChild(el);

      // Auto-cierre con animación
      setTimeout(() => {
        el.classList.add('is-leaving');
        el.addEventListener('animationend', () => el.remove(), { once: true });
      }, Config.TOAST_DURATION);
    },
  };


  /* ===================================================
     10. MODAL — Componente de confirmación
     =================================================== */
  const Modal = {
    _confirmHandler: null,  // Referencia al handler para poder removerlo

    /** Inicializa los listeners del modal (solo se llama una vez) */
    init() {
      DOM.modalCancel().addEventListener('click', () => this.close());
      DOM.deleteModal().addEventListener('click', (e) => {
        if (e.target === DOM.deleteModal()) this.close();
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && DOM.deleteModal().classList.contains('is-open')) {
          this.close();
        }
      });
    },

    /**
     * Abre el modal con texto personalizado y callback de confirmación.
     * @param {string} taskText — Texto de la tarea a eliminar (preview)
     * @param {Function} onConfirm — Callback al confirmar
     */
    open(taskText, onConfirm) {
      const preview = taskText.length > 60
        ? taskText.slice(0, 57) + '…'
        : taskText;
      DOM.modalDesc().textContent = `"${preview}"`;
      DOM.deleteModal().classList.add('is-open');
      DOM.deleteModal().setAttribute('aria-hidden', 'false');

      // Clonar para limpiar listeners previos
      const oldBtn = DOM.modalConfirm();
      const newBtn = oldBtn.cloneNode(true);
      oldBtn.replaceWith(newBtn);

      newBtn.addEventListener('click', () => {
        onConfirm();
        this.close();
      }, { once: true });

      // Focus trap: enfocar el botón cancelar para accesibilidad
      setTimeout(() => DOM.modalCancel().focus(), 50);
    },

    close() {
      DOM.deleteModal().classList.remove('is-open');
      DOM.deleteModal().setAttribute('aria-hidden', 'true');
    },
  };


  /* ===================================================
     11. THEME — Gestión del tema visual
     =================================================== */
  const Theme = {
    /**
     * Aplica el tema al documento.
     * @param {string} theme — 'light' | 'dark'
     */
    apply(theme) {
      document.documentElement.setAttribute('data-theme', theme);
      DOM.themeToggle().setAttribute(
        'aria-label',
        theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'
      );
      // La actualización de íconos la hace el CSS via [data-theme]
    },

    /** Detecta preferencia del sistema operativo */
    detectSystem() {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    },

    /** Alterna entre claro y oscuro */
    toggle() {
      const next = State.theme === 'light' ? 'dark' : 'light';
      Actions.setTheme(next);
      this.apply(next);
      Toast.show(next === 'dark' ? '🌙 Modo oscuro activado' : '☀️ Modo claro activado');
    },
  };


  /* ===================================================
     12. RENDER — Motor de renderizado
     =================================================== */
  const Render = {
    /** Renderizado completo de la interfaz */
    all() {
      this.taskList();
      this.stats();
      this.filterPills();
      this.heroCopy();
    },

    /** Renderiza la lista de tareas según el filtro activo */
    taskList() {
      const container  = DOM.taskList();
      const filtered   = Selectors.getFilteredTasks();

      // Estado vacío
      if (filtered.length === 0) {
        const { icon, title, sub } = Config.EMPTY_STATES[State.filter];
        container.innerHTML = `
          <div class="empty-state" role="status">
            <div class="empty-illustration" aria-hidden="true">${icon}</div>
            <p class="empty-title">${title}</p>
            <p class="empty-sub">${sub}</p>
          </div>
        `;
        return;
      }

      // Sincronizar DOM (agregar/quitar elementos sin re-renderizar todo)
      const existingIds = new Set(
        [...container.querySelectorAll('.task-item')].map(el => el.dataset.id)
      );
      const incomingIds = new Set(filtered.map(t => t.id));

      // Remover elementos que ya no corresponden al filtro
      existingIds.forEach(id => {
        if (!incomingIds.has(id)) {
          const el = container.querySelector(`[data-id="${id}"]`);
          el?.remove();
        }
      });

      // Remover empty-state si existe
      container.querySelector('.empty-state')?.remove();

      // Agregar o actualizar elementos
      filtered.forEach((task, index) => {
        let el = container.querySelector(`[data-id="${task.id}"]`);

        if (!el) {
          // Nueva tarea: crear y agregar con delay de stagger
          el = this.createTaskElement(task);
          el.style.animationDelay = `${index * 30}ms`;
          container.appendChild(el);
        } else {
          // Existente: actualizar estado
          this.syncTaskElement(el, task);
        }
      });
    },

    /**
     * Crea el elemento DOM completo de una tarea.
     * @param {Object} task
     * @returns {HTMLElement}
     */
    createTaskElement(task) {
      const el = document.createElement('div');
      el.className   = `task-item${task.completed ? ' completed' : ''}`;
      el.dataset.id  = task.id;
      el.setAttribute('role', 'listitem');
      el.innerHTML   = this.taskInnerHTML(task);
      this.bindTaskEvents(el, task);
      return el;
    },

    /**
     * HTML interno de un ítem de tarea.
     * @param {Object} task
     * @returns {string}
     */
    taskInnerHTML(task) {
      return `
        <!-- Checkbox -->
        <div
          class="task-checkbox"
          role="checkbox"
          aria-checked="${task.completed}"
          tabindex="0"
          aria-label="${task.completed ? 'Marcar como pendiente' : 'Marcar como completada'}"
        >
          <svg class="check-svg" width="12" height="12" viewBox="0 0 24 24"
               fill="none" stroke="#fff" stroke-width="3"
               stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="20 6 9 17 4 12"/>
          </svg>
        </div>

        <!-- Cuerpo del texto -->
        <div class="task-body">
          <span class="task-text">${task.text}</span>
          <div class="task-meta">
            <span class="task-date" aria-label="Creada el ${formatDate(task.createdAt)}">
              ${formatDate(task.createdAt)}
            </span>
          </div>
        </div>

        <!-- Acciones -->
        <div class="task-actions" aria-label="Acciones de la tarea">
          <button
            class="btn-task btn-task--edit"
            aria-label="Editar tarea"
            title="Editar"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
                 stroke="currentColor" stroke-width="2"
                 stroke-linecap="round" stroke-linejoin="round">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
            </svg>
          </button>
          <button
            class="btn-task btn-task--delete"
            aria-label="Eliminar tarea"
            title="Eliminar"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
                 stroke="currentColor" stroke-width="2"
                 stroke-linecap="round" stroke-linejoin="round">
              <polyline points="3 6 5 6 21 6"/>
              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
              <path d="M10 11v6"/><path d="M14 11v6"/>
              <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
            </svg>
          </button>
        </div>
      `;
    },

    /**
     * Sincroniza un elemento DOM existente con el estado actual de la tarea.
     * Evita re-crear el DOM innecesariamente.
     * @param {HTMLElement} el
     * @param {Object} task
     */
    syncTaskElement(el, task) {
      el.classList.toggle('completed', task.completed);
      const textEl = el.querySelector('.task-text');
      if (textEl && textEl.textContent !== task.text) textEl.textContent = task.text;
      const checkbox = el.querySelector('.task-checkbox');
      if (checkbox) {
        checkbox.setAttribute('aria-checked', String(task.completed));
        checkbox.setAttribute('aria-label', task.completed ? 'Marcar como pendiente' : 'Marcar como completada');
      }
    },

    /**
     * Vincula todos los eventos de interacción a un ítem de tarea.
     * @param {HTMLElement} el
     * @param {Object} task — Referencia al objeto tarea (se muta en Actions)
     */
    bindTaskEvents(el, task) {
      const checkbox   = el.querySelector('.task-checkbox');
      const editBtn    = el.querySelector('.btn-task--edit');
      const deleteBtn  = el.querySelector('.btn-task--delete');

      // Toggle completado (click y teclado)
      const doToggle = () => {
        const updated = Actions.toggleTask(task.id);
        if (updated) {
          this.syncTaskElement(el, updated);
          this.stats();
          this.filterPills();
          this.heroCopy();
          Toast.show(updated.completed ? '✅ Tarea completada' : '↩️ Marcada como pendiente');
        }
      };
      checkbox.addEventListener('click', doToggle);
      checkbox.addEventListener('keydown', e => {
        if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); doToggle(); }
      });

      // Editar
      editBtn.addEventListener('click', () => this.enterEditMode(el, task));

      // Eliminar con confirmación
      deleteBtn.addEventListener('click', () => {
        Modal.open(task.text, () => {
          // Animar salida antes de eliminar del DOM
          el.classList.add('is-removing');
          el.addEventListener('animationend', () => {
            Actions.deleteTask(task.id);
            el.remove();
            // Si la lista quedó vacía, re-renderizar para mostrar empty state
            if (Selectors.getFilteredTasks().length === 0) this.taskList();
            this.stats();
            this.filterPills();
            this.heroCopy();
            Toast.show('🗑️ Tarea eliminada');
          }, { once: true });
        });
      });
    },

    /**
     * Activa el modo edición inline en un ítem de tarea.
     * @param {HTMLElement} el
     * @param {Object} task
     */
    enterEditMode(el, task) {
      const body    = el.querySelector('.task-body');
      const actions = el.querySelector('.task-actions');
      const origText = task.text;

      // Reemplazar texto con input
      body.innerHTML = `
        <input
          class="task-edit-input"
          type="text"
          value="${task.text}"
          maxlength="${Config.MAX_TASK_LENGTH}"
          aria-label="Editar tarea"
        />
      `;

      // Botón guardar
      actions.innerHTML = `
        <button class="btn-task btn-task--save" aria-label="Guardar cambios" title="Guardar (Enter)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
               stroke="currentColor" stroke-width="2.5"
               stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12"/>
          </svg>
        </button>
      `;

      const input   = body.querySelector('.task-edit-input');
      const saveBtn = actions.querySelector('.btn-task--save');

      input.focus();
      input.select();

      const save = () => {
        const newText = input.value;
        if (Actions.editTask(task.id, newText)) {
          task.text = sanitize(newText.trim());
          // Restaurar vista normal
          body.innerHTML = `
            <span class="task-text">${task.text}</span>
            <div class="task-meta">
              <span class="task-date">${formatDate(task.createdAt)}</span>
            </div>
          `;
          // Restaurar botones
          el.innerHTML = this.taskInnerHTML(task);
          this.bindTaskEvents(el, task);
          Toast.show('✏️ Tarea actualizada');
        } else {
          // Texto vacío: cancelar edición
          cancelEdit();
        }
      };

      const cancelEdit = () => {
        task.text = origText;
        el.innerHTML = this.taskInnerHTML(task);
        this.bindTaskEvents(el, task);
      };

      saveBtn.addEventListener('click', save);
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter')  { e.preventDefault(); save(); }
        if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
      });
    },

    /** Actualiza todos los contadores y el badge del header */
    stats() {
      const total     = Selectors.countAll();
      const pending   = Selectors.countPending();
      const completed = Selectors.countCompleted();
      const badge     = DOM.pendingBadge();

      DOM.countAll().textContent       = total;
      DOM.countPending().textContent   = pending;
      DOM.countCompleted().textContent = completed;

      badge.textContent = pending;
      badge.dataset.count = pending;  // para estilos CSS via atributo
      badge.setAttribute('aria-label', `${pending} tareas pendientes`);

      // Animación de pulso al cambiar
      badge.animate(
        [{ transform: 'scale(1.3)' }, { transform: 'scale(1)' }],
        { duration: 300, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' }
      );
    },

    /** Actualiza el estado visual de los filtros */
    filterPills() {
      DOM.filterPills().forEach(pill => {
        const isActive = pill.dataset.filter === State.filter;
        pill.classList.toggle('active', isActive);
        pill.setAttribute('aria-pressed', String(isActive));
      });
    },

    /** Actualiza el subtítulo dinámico del hero */
    heroCopy() {
      const total   = Selectors.countAll();
      const pending = Selectors.countPending();
      const done    = Selectors.countCompleted();
      let msg;

      if (total === 0) {
        msg = 'Empezá agregando tu primera tarea.';
      } else if (pending === 0) {
        msg = `🎉 ¡Todo listo! ${done} tarea${done !== 1 ? 's' : ''} completada${done !== 1 ? 's' : ''}.`;
      } else {
        msg = `${pending} pendiente${pending !== 1 ? 's' : ''} · ${done} completada${done !== 1 ? 's' : ''} de ${total}`;
      }

      DOM.heroSub().textContent = msg;
    },
  };


  /* ===================================================
     13. EVENTS — Binding de eventos globales
     =================================================== */
  function bindGlobalEvents() {
    // ── Agregar tarea ──────────────────────────────────
    const handleAdd = () => {
      const input = DOM.taskInput();
      const text  = input.value;

      if (!text.trim()) {
        // Feedback visual: sacudir el input
        input.animate(
          [
            { transform: 'translateX(0)' },
            { transform: 'translateX(-6px)' },
            { transform: 'translateX(6px)' },
            { transform: 'translateX(-4px)' },
            { transform: 'translateX(0)' },
          ],
          { duration: 300, easing: 'ease-out' }
        );
        input.focus();
        return;
      }

      const task = Actions.addTask(text);
      if (!task) return;

      input.value = '';
      input.focus();

      // Si el filtro actual no mostraría la nueva tarea (completed), cambiar a 'all'
      if (State.filter === 'completed') {
        Actions.setFilter('all');
      }

      Render.all();
      Toast.show('➕ Tarea agregada');
    };

    DOM.addBtn().addEventListener('click', handleAdd);
    DOM.taskInput().addEventListener('keydown', e => {
      if (e.key === 'Enter') handleAdd();
    });

    // ── Filtros ────────────────────────────────────────
    DOM.filterPills().forEach(pill => {
      pill.addEventListener('click', () => {
        Actions.setFilter(pill.dataset.filter);
        Render.filterPills();
        Render.taskList();
      });
    });

    // ── Tema ──────────────────────────────────────────
    DOM.themeToggle().addEventListener('click', () => Theme.toggle());

    // Escuchar cambios del sistema (si el usuario cambia el SO)
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => {
      // Solo aplicar si el usuario no tiene preferencia guardada
      if (!Storage.loadTheme()) {
        Actions.setTheme(e.matches ? 'dark' : 'light');
        Theme.apply(State.theme);
      }
    });
  }


  /* ===================================================
     14. APP — Inicialización principal
     =================================================== */
  function init() {
    // 1. Cargar datos persistidos
    State.tasks = Storage.loadTasks();

    // 2. Resolver tema: guardado → sistema → claro
    const savedTheme = Storage.loadTheme();
    State.theme = savedTheme || Theme.detectSystem();

    // 3. Aplicar tema antes del primer render (evita flash)
    Theme.apply(State.theme);

    // 4. Inicializar componentes
    Modal.init();
    bindGlobalEvents();

    // 5. Render inicial
    Render.all();

    // 6. Log de desarrollo
    console.log(
      '%c TaskFlow %c v2.0 ',
      'background:#c84b2f;color:#fff;padding:2px 4px;border-radius:4px 0 0 4px;font-weight:700',
      'background:#222;color:#fff;padding:2px 6px;border-radius:0 4px 4px 0',
      `\n→ ${State.tasks.length} tareas cargadas`
    );
  }


  /* ===================================================
     API PÚBLICA — expuesta para testing o extensiones
     =================================================== */
  return {
    init,
    // Exponer módulos para testing / extensión desde consola:
    // TaskFlow.Actions.addTask('prueba')
    // TaskFlow.Selectors.countPending()
    State,
    Actions,
    Selectors,
    Toast,
  };

})();


/* =====================================================
   BOOTSTRAP — Arrancar cuando el DOM esté listo
   ===================================================== */
document.addEventListener('DOMContentLoaded', () => TaskFlow.init());


/* =====================================================
   SERVICE WORKER — Registro para PWA (activar cuando
   tengas sw.js y manifest.json)
   =====================================================

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js')
      .then(reg => console.log('[SW] Registrado:', reg.scope))
      .catch(err => console.warn('[SW] Error:', err));
  });
}

*/
