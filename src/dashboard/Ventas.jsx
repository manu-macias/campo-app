import { useState } from 'react'
import { registrarOperacion } from '../lib/db.js'
import { FMT, precioParaFecha, labelGrano } from '../lib/scoring.js'

const hoy = () => new Date().toISOString().slice(0, 10)
const lineaVacia = () => ({ socioId: '', tn: '', pesos: '', nota: '' })
// Toneladas con hasta 2 decimales (FMT redondea a entero: sirve solo para $).
const FTN = (n) => Number(n).toLocaleString('es-AR', { maximumFractionDigits: 2 })
const fmtFecha = (f) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`
// Parsea aceptando coma decimal (es-AR): "1,5" → 1.5. Como en herramientas-campo.
const parseNum = (s) => parseFloat(String(s).replace(',', '.'))
// Deja solo dígitos y un separador decimal (coma o punto) mientras se tipea.
const soloDecimal = (s) => s.replace(/[^\d.,]/g, '')

export default function Ventas({ grupo, campania, socios, precios, onCambio }) {
  // Granos del contrato (los contratos viejos, sin migrar, quedan como soja).
  const granos = (campania?.granos?.length ? campania.granos : ['soja'])
  // Si hay stock de dólares en caja, se puede vender también: se trata como un
  // "vendible" más (US$ × cotización del dólar = pesos), atribuido a un socio.
  const vendibles = Number(campania?.dolares) > 0 ? [...granos, 'dolar'] : granos
  const multi = vendibles.length > 1

  const [modo, setModo] = useState('individual') // 'individual' | 'conjunta'
  const [fecha, setFecha] = useState(hoy())
  const [grano, setGrano] = useState(granos[0])
  const [diasCobro, setDiasCobro] = useState('') // días desde la venta hasta el cobro
  const [notaOp, setNotaOp] = useState('')       // para qué fue la venta entera
  const [lineas, setLineas] = useState([lineaVacia()])
  // Qué líneas tienen la nota abierta (se despliega con "+ nota" para no
  // agrandar el formulario cuando no se usa).
  const [notaAbierta, setNotaAbierta] = useState({})
  const [guardando, setGuardando] = useState(false)
  const [msg, setMsg] = useState(null)

  // Vender dólares se comporta igual que un grano, pero la unidad es US$ y la
  // cotización es la del dólar (columna 'dolar' de precios).
  const esDolar = grano === 'dolar'
  const unidad = esDolar ? 'US$' : 'tn'

  if (!campania) {
    return <div className="card muted">No hay una campaña activa para este grupo.</div>
  }

  // Cotización con la que se registra la venta: la pizarra vigente en la fecha
  // elegida (esa fecha, o la más reciente anterior si ese día no hubo pizarra);
  // para hoy cae en la última conocida (provisional).
  const cotiz = precioParaFecha(precios, grano, fecha)
  const precioHoy = cotiz.precio

  // Calculadora bidireccional tn ↔ pesos, por línea, al precio de la cotización.
  // Las toneladas aceptan coma decimal (es-AR): se guarda lo tipeado y se parsea
  // con parseNum al calcular.
  const setLinea = (i, patch) => setLineas(ls => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  const onTn = (i, raw) => {
    const tn = soloDecimal(raw)
    const n = parseNum(tn)
    const pesos = precioHoy && tn !== '' && !isNaN(n) ? String(Math.round(n * precioHoy)) : ''
    setLinea(i, { tn, pesos })
  }
  const onPesos = (i, raw) => {
    const n = parseNum(raw)
    const tn = precioHoy && raw !== '' && !isNaN(n) ? String(Math.round((n / precioHoy) * 100) / 100) : ''
    setLinea(i, { pesos: raw, tn })
  }
  // Recalcula los pesos de todas las líneas con un precio nuevo (tn manda).
  const recalcPesos = (p) => setLineas(ls => ls.map(l => {
    const n = parseNum(l.tn)
    const pesos = p && l.tn !== '' && !isNaN(n) ? String(Math.round(n * p)) : ''
    return { ...l, pesos }
  }))
  // Al cambiar grano o fecha, el precio aplicable cambia → recalcula los pesos.
  const onGrano = (g) => { setGrano(g); recalcPesos(precioParaFecha(precios, g, fecha).precio) }
  const onFecha = (f) => { setFecha(f); recalcPesos(precioParaFecha(precios, grano, f).precio) }

  // Cambio de modo: individual = 1 línea; conjunta = arranca en 2.
  const cambiarModo = (m) => {
    setModo(m)
    setMsg(null)
    setLineas(ls => {
      if (m === 'individual') return [ls[0] || lineaVacia()]
      return ls.length >= 2 ? ls : [...ls, ...Array(2 - ls.length).fill(0).map(lineaVacia)]
    })
  }
  const agregarLinea = () => setLineas(ls => [...ls, lineaVacia()])
  const quitarLinea = (i) => setLineas(ls => (ls.length <= 2 ? ls : ls.filter((_, j) => j !== i)))

  // Socios ya elegidos en otras líneas (para no repetir a alguien en una conjunta).
  const usados = (i) => new Set(lineas.filter((_, j) => j !== i).map(l => l.socioId).filter(Boolean))

  // Total en vivo de la operación (suma de líneas cargadas).
  const totTn = lineas.reduce((a, l) => a + (parseNum(l.tn) || 0), 0)
  const totPesos = lineas.reduce((a, l) => a + (Number(l.pesos) || 0), 0)

  const guardar = async () => {
    const validas = lineas.filter(l => l.socioId && parseNum(l.tn) > 0)
    if (modo === 'individual' && validas.length < 1) {
      setMsg({ ok: false, txt: `Completá socio y ${esDolar ? 'US$' : 'toneladas'} (> 0).` }); return
    }
    if (modo === 'conjunta' && validas.length < 2) {
      setMsg({ ok: false, txt: `Una venta conjunta necesita al menos 2 socios con ${esDolar ? 'US$' : 'toneladas'}.` }); return
    }
    const ids = validas.map(l => l.socioId)
    if (new Set(ids).size !== ids.length) {
      setMsg({ ok: false, txt: 'Hay un socio repetido en la venta conjunta.' }); return
    }
    if (!(Number(precioHoy) > 0)) {
      setMsg({ ok: false, txt: `No hay precio de ${labelGrano(grano)} cargado; no se puede facturar.` }); return
    }
    setGuardando(true); setMsg(null)
    try {
      await registrarOperacion({
        grupoId: grupo.id, campaniaId: campania.id,
        fecha, precioSoja: precioHoy, grano, diasCobro, notaOperacion: notaOp,
        lineas: validas.map(l => ({ socioId: l.socioId, toneladas: parseNum(l.tn), nota: l.nota })),
      })
      const n = validas.length
      setMsg({ ok: true, txt: n > 1 ? `Venta conjunta registrada (${n} socios).` : 'Venta registrada.' })
      setLineas(modo === 'conjunta' ? [lineaVacia(), lineaVacia()] : [lineaVacia()])
      setNotaOp(''); setNotaAbierta({})
      await onCambio()
    } catch (e) {
      setMsg({ ok: false, txt: e.message || 'No se pudo registrar.' })
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div>
      <div className="card">
        <div className="card-title">Registrar venta</div>

        {/* Tipo de venta: individual (un socio) o conjunta (varios reparten) */}
        <div className="modo-seg" role="tablist" aria-label="Tipo de venta">
          <button type="button" role="tab" aria-selected={modo === 'individual'}
            className={'modo-seg-btn' + (modo === 'individual' ? ' on' : '')}
            onClick={() => cambiarModo('individual')}>
            <span className="modo-seg-ico" aria-hidden="true">👤</span> Individual
          </button>
          <button type="button" role="tab" aria-selected={modo === 'conjunta'}
            className={'modo-seg-btn' + (modo === 'conjunta' ? ' on' : '')}
            onClick={() => cambiarModo('conjunta')}>
            <span className="modo-seg-ico" aria-hidden="true">👥</span> Conjunta
          </button>
        </div>
        <div className="modo-hint">
          {modo === 'individual'
            ? 'La venta la hace un solo socio.'
            : 'Una misma venta repartida entre varios socios (cada uno con sus toneladas).'}
        </div>

        {multi && (
          <div className="grano-chips" style={{ marginBottom: 10 }}>
            {vendibles.map(id => (
              <button type="button" key={id}
                className={'grano-chip' + (grano === id ? ' on' : '')}
                onClick={() => onGrano(id)}>{labelGrano(id)}</button>
            ))}
          </div>
        )}

        {/* Datos compartidos por toda la operación: fecha + plazo de cobro */}
        <div className="op-shared">
          <div className="field-fecha">
            <label htmlFor="venta-fecha">Fecha de la venta</label>
            <input id="venta-fecha" type="date" value={fecha} max={hoy()}
              onChange={e => onFecha(e.target.value)} />
          </div>
          <div className="field-cobro">
            <label htmlFor="venta-cobro">Días hasta el cobro</label>
            <input id="venta-cobro" type="number" min="0" step="1" inputMode="numeric"
              placeholder="Ej: 10" value={diasCobro}
              onChange={e => setDiasCobro(e.target.value)} />
          </div>
        </div>
        <div className="modo-hint" style={{ marginTop: -4 }}>
          Desde que vendés hasta que entra la plata. Dibuja una barra de progreso en Historia.
        </div>

        {/* Para qué es la venta entera (opcional) */}
        <div className="field-nota">
          <label htmlFor="venta-nota">Para qué es esta venta <span className="opt">(opcional)</span></label>
          <input id="venta-nota" type="text" maxLength={140}
            placeholder="Ej: pagar el arrendamiento"
            value={notaOp} onChange={e => setNotaOp(e.target.value)} />
        </div>

        {/* Líneas: 1 en individual, N en conjunta */}
        <div className="lineas">
          {lineas.map((l, i) => {
            const ocupados = usados(i)
            return (
              <div className="linea" key={i}>
                {modo === 'conjunta' && <span className="linea-idx">{i + 1}</span>}
                <div className="linea-campos">
                  <select required value={l.socioId} onChange={e => setLinea(i, { socioId: e.target.value })}>
                    <option value="" disabled>Socio</option>
                    {socios.map(s => (
                      <option key={s.id} value={s.id} disabled={ocupados.has(s.id)}>{s.nombre}</option>
                    ))}
                  </select>
                  <input type="text" placeholder={esDolar ? 'US$' : 'Tn'} inputMode="decimal"
                    value={l.tn} onChange={e => onTn(i, e.target.value)} />
                  <input type="number" min="0" step="1000" placeholder="Pesos" inputMode="numeric"
                    value={l.pesos} onChange={e => onPesos(i, e.target.value)} />
                  {/* Nota del socio: se despliega a pedido para no agrandar el
                      formulario cuando no se usa. Si ya tiene texto, queda fija. */}
                  {(notaAbierta[i] || l.nota) ? (
                    <input className="linea-nota" type="text" maxLength={140}
                      placeholder={`Para qué es lo de ${socios.find(s => s.id === l.socioId)?.nombre || 'este socio'}`}
                      value={l.nota} onChange={e => setLinea(i, { nota: e.target.value })} />
                  ) : (
                    <button type="button" className="linea-nota-add"
                      onClick={() => setNotaAbierta(a => ({ ...a, [i]: true }))}>
                      + nota
                    </button>
                  )}
                </div>
                {modo === 'conjunta' && (
                  <button type="button" className="linea-x" aria-label="quitar socio"
                    disabled={lineas.length <= 2} onClick={() => quitarLinea(i)}>×</button>
                )}
              </div>
            )
          })}
        </div>

        {modo === 'conjunta' && (
          <button type="button" className="linea-add" onClick={agregarLinea}>+ Agregar socio</button>
        )}

        <div className="venta-rate">
          {precioHoy ? (
            <>Cotización {multi ? labelGrano(grano) + ' ' : ''}
              {cotiz.provisional ? 'de hoy' : `del ${fmtFecha(cotiz.fecha)}`} <b>${FMT(precioHoy)}/{esDolar ? 'USD' : 'tn'}</b>
              {totTn > 0
                ? <> · {modo === 'conjunta' ? 'total ' : ''}{FTN(totTn)} {unidad} = <b className="soja">${FMT(totPesos)}</b></>
                : ` · tipeá ${esDolar ? 'US$' : 'toneladas'} o pesos y se calcula solo`}</>
          ) : `Sin precio de ${labelGrano(grano)} — no se puede registrar la venta`}
        </div>
        {esDolar && (
          <div className="muted" style={{ fontSize: 11.5, marginTop: 4 }}>
            Dólar oficial: promedio entre compra y venta.
          </div>
        )}

        <button className="btn primary" disabled={guardando} onClick={guardar}>
          {guardando ? 'Guardando…' : (modo === 'conjunta' ? 'Registrar venta conjunta' : 'Registrar venta')}
        </button>
        {msg && <div className={msg.ok ? 'ok' : 'error'}>{msg.txt}</div>}
      </div>

      <div className="card muted historia-cta" style={{ marginTop: 12 }}>
        El detalle de todas las ventas —individuales y conjuntas, por socio y por fecha— está en la pestaña <b>Historia</b>.
      </div>
    </div>
  )
}
