// js/pedidos-admin.js - RF-13 Gestión de pedidos en el panel de administración.
// Lista los pedidos y permite avanzar su estado (pagado → enviado → entregado) o cancelarlos.
(function () {
    const API = window.ONACH_API_BASE + '/admin/orders';
    const token = () => localStorage.getItem('onachStoreToken');
    const fmt = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
    const msg = (t, error) => {
        const el = document.getElementById('pedidos-admin-mensaje');
        if (el) { el.textContent = t; el.style.color = error ? '#b00020' : '#1b5e20'; }
    };
    const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    async function cargarPedidos() {
        const tbody = document.getElementById('tabla-pedidos-body');
        if (!tbody) return;
        const estado = document.getElementById('filtro-estado-pedido').value;
        try {
            const r = await fetch(API + (estado ? `?estado=${estado}` : ''), { headers: { Authorization: `Bearer ${token()}` } });
            const datos = await r.json();
            if (!r.ok) throw new Error(datos.error || `Error HTTP ${r.status}`);
            tbody.innerHTML = datos.length ? datos.map((p) => `
                <tr>
                    <td>${esc(p.folio)}</td>
                    <td>${esc(p.cliente)}</td>
                    <td>${new Date(p.fecha).toLocaleString('es-MX')}</td>
                    <td>${p.piezas}</td>
                    <td>${fmt.format(p.total)}</td>
                    <td>${esc(p.estado)}</td>
                    <td>${p.siguientes.map((s) => `<button class="btn-api" data-id="${p.id}" data-estado="${s}" aria-label="Marcar ${esc(p.folio)} como ${s}">${s === 'cancelado' ? 'Cancelar' : 'Marcar ' + s}</button>`).join(' ') || '—'}</td>
                </tr>`).join('') : '<tr><td colspan="7">Sin pedidos.</td></tr>';
        } catch (e) {
            tbody.innerHTML = '';
            msg(e.message, true);
        }
    }

    async function cambiarEstado(id, estado) {
        if (estado === 'cancelado' && !confirm('¿Cancelar el pedido? Las piezas regresan al inventario.')) return;
        const r = await fetch(`${API}/${id}/estado`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ estado })
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) return msg(d.error || `Error HTTP ${r.status}`, true);
        msg(`Pedido ${d.folio}: ${d.anterior} → ${d.estado}`);
        cargarPedidos();
    }

    document.addEventListener('DOMContentLoaded', () => {
        const tbody = document.getElementById('tabla-pedidos-body');
        if (!tbody) return;
        document.getElementById('filtro-estado-pedido').addEventListener('change', cargarPedidos);
        tbody.addEventListener('click', (e) => {
            const b = e.target.closest('button[data-id]');
            if (b) cambiarEstado(b.dataset.id, b.dataset.estado);
        });
        cargarPedidos();
    });
})();
