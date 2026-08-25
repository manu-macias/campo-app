// Ticket de reparto: dibuja en un canvas la tabla "Reparto de la venta" (quién,
// toneladas, pesos) y lo comparte por el menú nativo del dispositivo (ideal para
// mandarlo por WhatsApp). Si el navegador no soporta compartir archivos, cae en
// descargar la imagen. Todos los importes ya vienen calculados desde la venta.

import { FMT } from './scoring.js'

const FTN = (n) => Number(n).toLocaleString('es-AR', { maximumFractionDigits: 2 })
const FDATE = (f) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'

// Recorta un texto para que entre en `max` px, agregando … si hace falta.
// Las notas son libres y pueden ser largas: mejor cortarlas que desbordar.
function recortar(x, t, max) {
  if (x.measureText(t).width <= max) return t
  let s = t
  while (s.length > 1 && x.measureText(s + '…').width > max) s = s.slice(0, -1)
  return s + '…'
}

// Dibuja el ticket y devuelve una Promise<Blob> (PNG en alta resolución @2x).
function generarTicketBlob({ fecha, grano, filas, totalTn, totalImporte, precio, unidad = 'tn', notaOperacion }) {
  const esDolar = unidad === 'US$'
  // La altura se adapta: filas más altas si algún socio dejó nota, y una línea
  // extra arriba si la venta entera tiene una.
  const hayNotas = filas.some(f => f.nota)
  const W = 900, rowH = hayNotas ? 96 : 76, headH = 68, totH = 82
  const top = 150 + (notaOperacion ? 32 : 0)
  const H = top + headH + filas.length * rowH + 14 + totH + 36

  const cv = document.createElement('canvas')
  cv.width = W * 2; cv.height = H * 2
  const x = cv.getContext('2d')
  x.scale(2, 2)

  const verde = '#1B5E20', verdeClaro = '#E9F4EA', gris = '#6B6B6B'
  x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, W, H)
  x.textAlign = 'center'

  x.fillStyle = verde; x.font = `800 38px ${FONT}`
  x.fillText('Reparto de la venta', W / 2, 62)
  x.fillStyle = gris; x.font = `400 25px ${FONT}`
  x.fillText('$' + FMT(totalImporte) + '  ·  $' + FMT(precio) + (esDolar ? ' por dólar' : ' por tonelada'), W / 2, 106)
  x.font = `400 17px ${FONT}`
  x.fillText((grano ? grano + ' · ' : '') + 'Venta del ' + FDATE(fecha), W / 2, 136)

  // Para qué fue la venta entera.
  if (notaOperacion) {
    x.font = `italic 400 20px ${FONT}`
    x.fillText(recortar(x, '“' + notaOperacion + '”', W - 100), W / 2, 168)
  }

  const L = 32, TW = W - 64
  const cx = [L + TW * 0.20, L + TW * 0.53, L + TW * 0.82]
  const rr = (x0, y0, w0, h0, r) => {
    x.beginPath(); x.moveTo(x0 + r, y0)
    x.arcTo(x0 + w0, y0, x0 + w0, y0 + h0, r); x.arcTo(x0 + w0, y0 + h0, x0, y0 + h0, r)
    x.arcTo(x0, y0 + h0, x0, y0, r); x.arcTo(x0, y0, x0 + w0, y0, r); x.closePath()
  }

  // Encabezado de la tabla.
  x.fillStyle = verde; rr(L, top, TW, headH, 14); x.fill()
  x.fillStyle = '#FFFFFF'; x.font = `700 25px ${FONT}`
  ;['Quién', esDolar ? 'Dólares' : 'Toneladas', 'Pesos'].forEach((t, i) => x.fillText(t, cx[i], top + headH / 2 + 9))

  // Filas por socio (fondo alternado).
  filas.forEach((f, i) => {
    const y = top + headH + i * rowH
    if (i % 2 === 0) { x.fillStyle = verdeClaro; x.fillRect(L, y, TW, rowH) }
    // Si el socio dejó nota, los datos suben un poco y la nota va debajo.
    const yb = f.nota ? y + rowH / 2 - 4 : y + rowH / 2 + 9
    x.fillStyle = '#222222'; x.font = `400 25px ${FONT}`
    x.fillText(f.nombre, cx[0], yb)
    x.fillText(FTN(f.tn) + ' ' + unidad, cx[1], yb)
    x.fillStyle = verde; x.font = `700 25px ${FONT}`
    x.fillText('$' + FMT(f.importe), cx[2], yb)
    if (f.nota) {
      x.fillStyle = gris; x.font = `italic 400 18px ${FONT}`
      x.fillText(recortar(x, f.nota, TW * 0.34), cx[0], y + rowH / 2 + 25)
    }
  })

  // Fila TOTAL (recuadrada).
  const ty = top + headH + filas.length * rowH + 14
  x.strokeStyle = verde; x.lineWidth = 2.5; rr(L, ty, TW, totH, 12); x.stroke()
  x.fillStyle = verde; x.font = `700 27px ${FONT}`
  x.fillText('TOTAL', cx[0], ty + totH / 2 + 10)
  x.fillText(FTN(totalTn) + ' ' + unidad, cx[1], ty + totH / 2 + 10)
  x.fillText('$' + FMT(totalImporte), cx[2], ty + totH / 2 + 10)

  return new Promise((resolve) => cv.toBlob(resolve, 'image/png'))
}

export async function compartirTicketReparto(datos) {
  const blob = await generarTicketBlob(datos)
  const slug = (datos.grano ? datos.grano.toLowerCase() + '-' : '') + datos.fecha
  const file = new File([blob], `reparto-${slug}.png`, { type: 'image/png' })

  // Compartir nativo (celu): abre el menú del sistema → WhatsApp, mail, etc.
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Reparto de la venta', text: 'Reparto del ' + FDATE(datos.fecha) })
      return
    } catch (e) {
      if (e.name === 'AbortError') return // el usuario cerró el menú: no descargamos
    }
  }
  // Fallback (escritorio / sin soporte): descarga la imagen.
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
