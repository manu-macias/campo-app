import { useEffect, useRef, useState, useMemo } from 'react'
import Chart from 'chart.js/auto'
import { FMT, ultimoPrecioDe, GRANOS, labelGrano } from '../lib/scoring.js'

export default function Precios({ precios }) {
  const ref = useRef(null)
  const chartRef = useRef(null)

  // Solo ofrecemos en el selector los granos que realmente tienen datos en la
  // serie (el job de BCR llena los 5, pero por las dudas no mostramos vacíos).
  const disponibles = useMemo(
    () => GRANOS.filter(g => precios.some(p => p[g.id] != null)),
    [precios]
  )
  const [grano, setGrano] = useState('soja')
  // Si el grano elegido no tiene datos, caemos al primero disponible.
  const activo = disponibles.some(g => g.id === grano) ? grano : (disponibles[0]?.id || 'soja')

  useEffect(() => {
    if (!ref.current || !precios.length) return
    if (chartRef.current) chartRef.current.destroy()

    const labels = precios.map(p => p.fecha.slice(8, 10) + '/' + p.fecha.slice(5, 7))
    const serie = precios.map(p => p[activo])
    const dolars = precios.map(p => p.dolar)
    const last = precios.length - 1
    const lastGrano = serie.reduce((acc, x, i) => (x != null ? i : acc), -1)

    chartRef.current = new Chart(ref.current, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: labelGrano(activo) + ' $/tn', data: serie, yAxisID: 'yGrano',
            borderColor: '#a3e635', backgroundColor: 'rgba(163,230,53,0.09)',
            borderWidth: 2.5, tension: 0.1, spanGaps: true, fill: false,
            pointRadius: serie.map((_, i) => (i === lastGrano ? 5 : 0)),
            pointBackgroundColor: '#a3e635', pointBorderColor: 'transparent',
          },
          {
            label: 'Dólar $/USD', data: dolars, yAxisID: 'yDolar',
            borderColor: '#f5a623', backgroundColor: 'rgba(245,166,35,0.06)',
            borderWidth: 2.5, tension: 0.1, spanGaps: true, fill: false,
            pointRadius: dolars.map((_, i) => (i === last ? 5 : 0)),
            pointBackgroundColor: '#f5a623', pointBorderColor: 'transparent',
          },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: true,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { labels: { color: '#b6c4ba', font: { size: 11 }, boxWidth: 12, padding: 16 } },
          tooltip: { callbacks: { label: ctx => '  ' + ctx.dataset.label + ': $' + FMT(ctx.parsed.y) } },
        },
        scales: {
          x: { ticks: { color: '#7e8f84', font: { size: 10 }, maxRotation: 45, autoSkip: true, maxTicksLimit: 10 }, grid: { color: 'rgba(42,56,46,0.7)' } },
          yGrano: { position: 'left', ticks: { color: '#a3e635', font: { size: 10 }, callback: v => '$' + (v / 1000).toFixed(0) + 'k' }, grid: { color: 'rgba(42,56,46,0.7)' } },
          yDolar: { position: 'right', ticks: { color: '#f5a623', font: { size: 10 }, callback: v => '$' + (v / 1000).toFixed(1) + 'k' }, grid: { drawOnChartArea: false } },
        },
      },
    })

    return () => { if (chartRef.current) { chartRef.current.destroy(); chartRef.current = null } }
  }, [precios, activo])

  if (!precios.length) {
    return (
      <div className="card muted">
        Todavía no hay datos de precios. Se cargan con el job de precios (BCR + dólar).
      </div>
    )
  }

  const precioGrano = ultimoPrecioDe(precios, activo).precio
  const precioDolar = ultimoPrecioDe(precios, 'dolar').precio

  return (
    <div>
      {disponibles.length > 1 && (
        <div className="seg">
          {disponibles.map(g => (
            <button
              key={g.id}
              className={'seg-btn' + (g.id === activo ? ' on' : '')}
              onClick={() => setGrano(g.id)}
            >
              {g.emoji} {g.label}
            </button>
          ))}
        </div>
      )}
      <div className="card">
        <div className="card-title">Evolución diaria</div>
        <canvas ref={ref} style={{ maxHeight: 260 }} />
      </div>
      <div className="resumen" style={{ marginTop: 12 }}>
        <span>{labelGrano(activo)} hoy: <b className="soja">{precioGrano != null ? '$' + FMT(precioGrano) : '—'}</b></span>
        <span>Dólar hoy: <b className="dolar">{precioDolar != null ? '$' + FMT(precioDolar) : '—'}</b></span>
      </div>
      <div className="muted" style={{ fontSize: 11.5, marginTop: 6 }}>
        Dólar oficial: promedio entre compra y venta.
      </div>
    </div>
  )
}
