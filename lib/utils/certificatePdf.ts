/**
 * Generador nativo y optimizado de certificados A4 para EDUMIN y AVANZA
 * Proporciona descarga directa de PDF A4 (Horizontal o Vertical)
 * sin dependencias pesadas, con máxima nitidez de impresión y proporciones exactas.
 */

import { 
  DisenoCoordenadas, 
  DISENO_DEFAULT_HORIZONTAL, 
  DISENO_DEFAULT_VERTICAL,
  ajustarConectorSinHuerfana,
  obtenerFontFamily,
  fuenteSoportaCursiva,
  formatearFechaSegunEstilo,
  calcularTamanoPxCanvas,
  resolverTamanoQrPt,
  formatearNombreSegunEstilo,
  resolverTextoHorasCreditos,
  resolverTextoHoras,
  resolverTextoCreditos,
  dividirTextoProgramaEnLineas
} from '@/components/certificates/AvanzaCertificateRenderer';
import QRCode from 'qrcode';
import { generarUrlQRValidacion } from '@/lib/utils/certificateUtils';

export interface CertificadoPdfData {
  creditos?: string | number;
  tipo: 'DIPLOMA' | 'MODULAR' | 'CURSO' | 'CIP' | 'MIAMI' | 'TALLER' | string;
  orientacion?: 'horizontal' | 'vertical';
  estudiante: string;
  programa: string;
  modulo?: string | null;
  horas?: string;
  fecha?: string;
  codigo: string;
  dni?: string;
  ciudad?: string;
  imagenFondoUrl?: string | null;
  incluyeQr?: boolean;
  diseno?: Partial<DisenoCoordenadas>;
}

/**
 * Empaqueta un buffer JPEG en una estructura binaria PDF 1.4 A4 válida.
 * Dimensiones estándar A4 (72 puntos por pulgada):
 * - Horizontal (Landscape): 841.89 pt ancho x 595.28 pt alto
 * - Vertical (Portrait): 595.28 pt ancho x 841.89 pt alto
 */
export function empaquetarJpegEnPdfA4(
  jpegBytes: Uint8Array,
  orientacion: 'horizontal' | 'vertical' = 'horizontal',
  imgWidthPx: number = 2480,
  imgHeightPx: number = 1754
): Uint8Array {
  const isLandscape = orientacion === 'horizontal';
  const pageW = isLandscape ? 841.89 : 595.28;
  const pageH = isLandscape ? 595.28 : 841.89;

  const encoder = new TextEncoder();

  const header = '%PDF-1.4\n';
  const obj1 = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  const obj2 = '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n';
  const obj3 = `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`;

  const imgHeader = `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgWidthPx} /Height ${imgHeightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`;
  const imgFooter = '\nendstream\nendobj\n';

  const contentStream = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im1 Do\nQ`;
  const obj5 = `5 0 obj\n<< /Length ${encoder.encode(contentStream).length} >>\nstream\n${contentStream}\nendstream\nendobj\n`;

  const partHeader = encoder.encode(header);
  const partObj1 = encoder.encode(obj1);
  const partObj2 = encoder.encode(obj2);
  const partObj3 = encoder.encode(obj3);
  const partImgHeader = encoder.encode(imgHeader);
  const partImgFooter = encoder.encode(imgFooter);
  const partObj5 = encoder.encode(obj5);

  // Calcular offsets para la tabla xref
  let currentOffset = partHeader.length;
  const offsets: string[] = ['0000000000 65535 f \n'];

  offsets.push(String(currentOffset).padStart(10, '0') + ' 00000 n \n');
  currentOffset += partObj1.length;

  offsets.push(String(currentOffset).padStart(10, '0') + ' 00000 n \n');
  currentOffset += partObj2.length;

  offsets.push(String(currentOffset).padStart(10, '0') + ' 00000 n \n');
  currentOffset += partObj3.length;

  offsets.push(String(currentOffset).padStart(10, '0') + ' 00000 n \n');
  currentOffset += partImgHeader.length + jpegBytes.length + partImgFooter.length;

  offsets.push(String(currentOffset).padStart(10, '0') + ' 00000 n \n');
  const xrefOffset = currentOffset + partObj5.length;

  const xref = `xref\n0 6\n${offsets.join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  const partXref = encoder.encode(xref);

  const totalLength = 
    partHeader.length +
    partObj1.length +
    partObj2.length +
    partObj3.length +
    partImgHeader.length +
    jpegBytes.length +
    partImgFooter.length +
    partObj5.length +
    partXref.length;

  const pdf = new Uint8Array(totalLength);
  let pos = 0;

  const pushPart = (chunk: Uint8Array) => {
    pdf.set(chunk, pos);
    pos += chunk.length;
  };

  pushPart(partHeader);
  pushPart(partObj1);
  pushPart(partObj2);
  pushPart(partObj3);
  pushPart(partImgHeader);
  pushPart(jpegBytes);
  pushPart(partImgFooter);
  pushPart(partObj5);
  pushPart(partXref);

  return pdf;
}

function buildCanvasFont(
  fontSize: number,
  fontFamily: string,
  negrita?: boolean,
  cursiva?: boolean
): string {
  const italic = cursiva ? 'italic ' : '';
  const weight = negrita ? 'bold ' : 'normal ';
  return `${italic}${weight}${fontSize}px ${fontFamily}`;
}

function drawStyledText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fontSize: number,
  subrayado?: boolean
) {
  const prevBaseline = ctx.textBaseline;
  let drawY = y;
  let underlineY = y + (fontSize * 0.55);

  if (prevBaseline === 'top') {
    ctx.textBaseline = 'alphabetic';
    const metrics = ctx.measureText(text);
    const ascent = metrics.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent;
    const descent = metrics.fontBoundingBoxDescent ?? metrics.actualBoundingBoxDescent;
    if (ascent !== undefined && descent !== undefined) {
      // Replica exactamente CSS `line-height: 1`: el bloque mide `fontSize` y el glifo se centra verticalmente
      const baselineOffset = (fontSize + ascent - descent) / 2;
      drawY = y + baselineOffset;
      underlineY = drawY + (fontSize * 0.14);
    } else {
      ctx.textBaseline = prevBaseline;
    }
  } else if (prevBaseline === 'middle') {
    ctx.textBaseline = 'alphabetic';
    const metrics = ctx.measureText(text);
    const ascent = metrics.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent;
    const descent = metrics.fontBoundingBoxDescent ?? metrics.actualBoundingBoxDescent;
    if (ascent !== undefined && descent !== undefined) {
      // Replica exactamente el centro vertical de una línea CSS con line-height
      drawY = y + (ascent - descent) / 2;
      underlineY = drawY + (fontSize * 0.14);
    } else {
      ctx.textBaseline = prevBaseline;
    }
  }

  ctx.fillText(text, x, drawY);
  if (subrayado) {
    const width = ctx.measureText(text).width;
    let startX = x;
    if (ctx.textAlign === 'center') {
      startX = x - width / 2;
    } else if (ctx.textAlign === 'right') {
      startX = x - width;
    }
    const prevStroke = ctx.strokeStyle;
    const prevLineWidth = ctx.lineWidth;
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = Math.max(1.5, fontSize * 0.06);
    ctx.beginPath();
    ctx.moveTo(startX, underlineY);
    ctx.lineTo(startX + width, underlineY);
    ctx.stroke();
    ctx.strokeStyle = prevStroke;
    ctx.lineWidth = prevLineWidth;
  }

  ctx.textBaseline = prevBaseline;
}

/**
 * Renderiza el certificado con máxima resolución sobre un canvas A4 y genera el PDF descargable
 */
export async function descargarCertificadoA4Pdf(data: CertificadoPdfData, nombreArchivo?: string): Promise<void> {
  const orientacion = data.orientacion || 'horizontal';
  const isLandscape = orientacion === 'horizontal';

  // Dimensiones A4 a 200 DPI (alta resolución nítida para impresión: 2338 x 1653)
  const canvasW = isLandscape ? 2338 : 1653;
  const canvasH = isLandscape ? 1653 : 2338;
  const anchoA4Cm = isLandscape ? 29.7 : 21.0;

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('No se pudo inicializar el contexto 2D para renderizar el certificado.');
  }

  // Fondo blanco base
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Determinar URL de fondo
  let bgUrl = data.imagenFondoUrl;
  if (!bgUrl) {
    const esDip = String(data.tipo).toUpperCase() === 'DIPLOMA';
    bgUrl = esDip 
      ? '/assets/certificates/plantilla_avanza_diploma_bg.png' 
      : '/assets/certificates/plantilla_avanza_modular_bg.png';
  }

  // Cargar fuentes web antes de dibujar en canvas para garantizar métricas y glifos idénticos
  if (typeof document !== 'undefined' && document.fonts) {
    try {
      await Promise.allSettled([
        document.fonts.load('bold 36px "Outfit"'),
        document.fonts.load('normal 24px "Outfit"'),
        document.fonts.load('bold 36px "Montserrat"'),
        document.fonts.load('normal 24px "Montserrat"'),
        document.fonts.load('italic bold 36px "Montserrat"'),
        document.fonts.load('italic normal 24px "Montserrat"'),
        document.fonts.load('bold 36px "Inter"'),
        document.fonts.load('normal 24px "Inter"'),
        document.fonts.load('italic bold 36px "Inter"'),
        document.fonts.load('italic normal 24px "Inter"'),
        document.fonts.load('bold 36px "Lato"'),
        document.fonts.load('normal 24px "Lato"'),
        document.fonts.load('italic bold 36px "Lato"'),
        document.fonts.load('italic normal 24px "Lato"'),
        document.fonts.load('bold 36px "Cinzel"'),
        document.fonts.load('normal 24px "Cinzel"'),
        document.fonts.load('bold 36px "Playfair Display"'),
        document.fonts.load('normal 24px "Playfair Display"'),
        document.fonts.load('italic bold 36px "Playfair Display"'),
        document.fonts.load('italic normal 24px "Playfair Display"'),
        document.fonts.load('bold 36px "Cormorant Garamond"'),
        document.fonts.load('normal 24px "Cormorant Garamond"'),
        document.fonts.load('italic bold 36px "Cormorant Garamond"'),
        document.fonts.load('italic normal 24px "Cormorant Garamond"'),
        document.fonts.load('bold 36px "Lora"'),
        document.fonts.load('normal 24px "Lora"'),
        document.fonts.load('italic bold 36px "Lora"'),
        document.fonts.load('italic normal 24px "Lora"'),
        document.fonts.load('bold 36px "Roboto"'),
        document.fonts.load('normal 24px "Roboto"'),
        document.fonts.load('italic bold 36px "Roboto"'),
        document.fonts.load('italic normal 24px "Roboto"'),
        document.fonts.load('bold 36px "Roboto Slab"'),
        document.fonts.load('normal 24px "Roboto Slab"'),
        document.fonts.load('bold 36px "Open Sans"'),
        document.fonts.load('normal 24px "Open Sans"'),
        document.fonts.load('italic bold 36px "Open Sans"'),
        document.fonts.load('italic normal 24px "Open Sans"'),
        document.fonts.load('bold 36px "Open Sauce Sans"'),
        document.fonts.load('normal 24px "Open Sauce Sans"'),
        document.fonts.load('italic bold 36px "Open Sauce Sans"'),
        document.fonts.load('italic normal 24px "Open Sauce Sans"'),
        document.fonts.load('bold 36px "Poppins"'),
        document.fonts.load('normal 24px "Poppins"'),
        document.fonts.load('italic bold 36px "Poppins"'),
        document.fonts.load('italic normal 24px "Poppins"'),
        document.fonts.ready
      ]);
    } catch {}
  }

  // Cargar imagen de fondo si existe manteniendo cover exacto (sin distorsión y centrada)
  // con soporte nativo para URLs locales, blob: y remotas sin bloqueos CORS
  if (bgUrl) {
    try {
      const img = new Image();
      let objectUrlToRevoke: string | null = null;
      let finalSrc = bgUrl;

      // Si es URL remota, intentamos fetch como blob para evitar completamente problemas de CORS en canvas
      if (bgUrl.startsWith('http://') || bgUrl.startsWith('https://')) {
        try {
          const res = await fetch(bgUrl);
          if (res.ok) {
            const blob = await res.blob();
            finalSrc = URL.createObjectURL(blob);
            objectUrlToRevoke = finalSrc;
          }
        } catch {
          // Si fetch directo falla, fallback a cargar con crossOrigin
          img.crossOrigin = 'anonymous';
        }
      }

      const cargada = await new Promise<boolean>((resolve) => {
        img.onload = () => resolve(true);
        img.onerror = () => {
          console.warn('No se pudo cargar la imagen de fondo en canvas:', bgUrl);
          resolve(false);
        };
        img.src = finalSrc;
      });

      if (cargada && img.complete && img.naturalWidth > 0) {
        const canvasRatio = canvasW / canvasH;
        const imgRatio = img.naturalWidth / img.naturalHeight;
        let drawW = canvasW;
        let drawH = canvasH;
        let offsetX = 0;
        let offsetY = 0;

        if (imgRatio > canvasRatio) {
          drawH = canvasH;
          drawW = canvasH * imgRatio;
          offsetX = (canvasW - drawW) / 2;
          offsetY = 0;
        } else {
          drawW = canvasW;
          drawH = canvasW / imgRatio;
          offsetX = 0;
          offsetY = (canvasH - drawH) / 2;
        }

        ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
      }

      if (objectUrlToRevoke) {
        URL.revokeObjectURL(objectUrlToRevoke);
      }
    } catch (e) {
      console.warn('Advertencia cargando imagen de fondo para PDF:', e);
    }
  }

  // Configuración de coordenadas resueltas
  const baseDefaults = isLandscape ? DISENO_DEFAULT_HORIZONTAL : DISENO_DEFAULT_VERTICAL;
  const cfg: DisenoCoordenadas = {
    estudiante: { ...baseDefaults.estudiante, ...(data.diseno?.estudiante || {}) },
    programa: { ...baseDefaults.programa, ...(data.diseno?.programa || {}) },
    horas: { ...baseDefaults.horas, ...(data.diseno?.horas || {}) },
    creditos: { ...baseDefaults.creditos, ...(data.diseno?.creditos || {}) },
    fecha: { ...baseDefaults.fecha, ...(data.diseno?.fecha || {}) },
    codigo: { ...baseDefaults.codigo, ...(data.diseno?.codigo || {}) },
    qr: { ...baseDefaults.qr, ...(data.diseno?.qr || {}) }
  };

  const esDiploma = String(data.tipo).toUpperCase() === 'DIPLOMA';
  const rawEstudiante = (data.estudiante || 'Quispe Ramos, Juan Carlos').trim();
  const nombreEstudiante = formatearNombreSegunEstilo(rawEstudiante, cfg.estudiante.formatoNombre);

  const progClean = (data.programa || '')
    .replace(/^Diplomado de Alta Especialización en\s*/i, '')
    .replace(/^Diplomado en\s*/i, '')
    .trim();
  const rawPrograma = progClean || data.programa || 'DERECHO MINERO';

  const modClean = (data.modulo || '')
    .replace(/^(?:M[óo]dulo\s*(?:\d+|[IVX]+|ÚNICO))[:\-\s]*/i, '')
    .trim();
  const rawModulo = modClean || data.modulo || 'LEGISLACIÓN MINERA Y MARCO LEGAL DEL SECTOR';

  const esModular = String(data.tipo).toUpperCase() === 'MODULAR' && Boolean(data.modulo);
  const textoProgramaBase = (esModular ? rawModulo : rawPrograma).toUpperCase();
  const textoProgramaFinal = ajustarConectorSinHuerfana(textoProgramaBase);

  // Redacción oficial de horas y créditos (horas y créditos, solo horas, solo créditos o personalizada)
  const horasTexto = resolverTextoHoras(
    cfg.horas,
    data.horas,
    esDiploma,
    data.creditos,
    (data as any).horasNumero
  );

  const creditosTexto = cfg.creditos
    ? resolverTextoCreditos(
        cfg.creditos,
        data.creditos,
        esDiploma,
        data.horas,
        (data as any).horasNumero
      )
    : '';
  
  // Fecha pura y prefijo configurable
  const fechaPura = formatearFechaSegunEstilo(data.fecha, cfg.fecha.formatoFecha || 'larga');
  const prefijoFecha = cfg.fecha.textoPrefijo !== undefined ? cfg.fecha.textoPrefijo : 'Fecha de emisión: ';
  const fechaTextoFinal = `${prefijoFecha}${fechaPura}`.trim();
  const codigoCert = data.codigo || 'HNYNXT2';

  // Anclaje en la esquina superior izquierda (0cm, 0cm = esquina superior izquierda del área de trabajo A4)
  ctx.textBaseline = 'top';

  // 1. NOMBRE DEL ESTUDIANTE: Proporción exacta en pt/px, siempre 1 sola línea y auto-escala sin corte
  if (cfg.estudiante.visible) {
    const estX = (cfg.estudiante.x / 100) * canvasW;
    const estY = (cfg.estudiante.y / 100) * canvasH;

    let maxEstudianteW = canvasW * 0.84;
    if (cfg.estudiante.anchoMaximoCm && cfg.estudiante.anchoMaximoCm > 0) {
      maxEstudianteW = canvasW * (cfg.estudiante.anchoMaximoCm / anchoA4Cm);
    } else if (cfg.estudiante.anchoMaximo) {
      maxEstudianteW = canvasW * (cfg.estudiante.anchoMaximo / 100);
    }

    const fontEstudiante = obtenerFontFamily(cfg.estudiante.fuente, '"Times New Roman", Times, Georgia, serif');
    const colorEstudiante = cfg.estudiante.color || '#000000';
    const esNegrita = !!cfg.estudiante.negrita;
    const esCursiva = !!cfg.estudiante.cursiva && fuenteSoportaCursiva(cfg.estudiante.fuente);

    let fontSize = calcularTamanoPxCanvas(
      cfg.estudiante.tamanoFuente || (isLandscape ? 36 : 28),
      orientacion,
      canvasW
    );

    ctx.font = buildCanvasFont(fontSize, fontEstudiante, esNegrita, esCursiva);
    let measuredWidth = ctx.measureText(nombreEstudiante).width;

    // Si excede el ancho máximo físico en cm, reducir suavemente escala para que jamás se corte ni desborde
    if (measuredWidth > maxEstudianteW && maxEstudianteW > 0) {
      const scale = maxEstudianteW / measuredWidth;
      fontSize = Math.max(14, Math.floor(fontSize * scale));
      ctx.font = buildCanvasFont(fontSize, fontEstudiante, esNegrita, esCursiva);
    }

    ctx.textAlign = cfg.estudiante.alineacion;
    let estDrawX = estX;
    if (cfg.estudiante.alineacion === 'center') {
      estDrawX = estX + (maxEstudianteW / 2);
    } else if (cfg.estudiante.alineacion === 'right') {
      estDrawX = estX + maxEstudianteW;
    }

    ctx.fillStyle = colorEstudiante;
    drawStyledText(ctx, nombreEstudiante, estDrawX, estY, fontSize, cfg.estudiante.subrayado);
  }

  // 2. TÍTULO DEL PROGRAMA O MÓDULO: Máximo 2 líneas en Horizontal / Máximo 3 líneas en Vertical
  if (cfg.programa.visible) {
    const progX = (cfg.programa.x / 100) * canvasW;
    const progY = (cfg.programa.y / 100) * canvasH;

    let maxProgW = canvasW * 0.86;
    if (cfg.programa.anchoMaximoCm && cfg.programa.anchoMaximoCm > 0) {
      maxProgW = canvasW * (cfg.programa.anchoMaximoCm / anchoA4Cm);
    } else if (cfg.programa.anchoMaximo) {
      maxProgW = canvasW * (cfg.programa.anchoMaximo / 100);
    }

    const fontProg = obtenerFontFamily(cfg.programa.fuente, '"Montserrat", "Segoe UI", Arial, sans-serif');
    const colorProg = cfg.programa.color || '#000000';
    const esNegritaProg = !!cfg.programa.negrita;
    const esCursivaProg = !!cfg.programa.cursiva && fuenteSoportaCursiva(cfg.programa.fuente);

    const baseProgPt = cfg.programa.tamanoFuente || (isLandscape ? 22 : 18);
    const anchoProgPt = (cfg.programa.anchoMaximoCm || (isLandscape ? 25.5 : 18.5)) / anchoA4Cm * (isLandscape ? 841.89 : 595.28);

    const { lineas: progLineas, tamanoFuentePt: progSizePt } = dividirTextoProgramaEnLineas(
      textoProgramaFinal,
      orientacion,
      anchoProgPt,
      baseProgPt,
      cfg.programa.fuente,
      esNegritaProg,
      esCursivaProg,
      cfg.programa.letterSpacing || 0
    );

    const progFontSize = calcularTamanoPxCanvas(progSizePt, orientacion, canvasW);

    ctx.font = buildCanvasFont(progFontSize, fontProg, esNegritaProg, esCursivaProg);
    (ctx as any).letterSpacing = `${((cfg.programa.letterSpacing || 0) * progFontSize).toFixed(2)}px`;
    ctx.fillStyle = colorProg;
    ctx.textAlign = cfg.programa.alineacion;

    let progDrawX = progX;
    if (cfg.programa.alineacion === 'center') {
      progDrawX = progX + (maxProgW / 2);
    } else if (cfg.programa.alineacion === 'right') {
      progDrawX = progX + maxProgW;
    }

    // Centrado vertical automático en Y (si pasa de 2 o 3 líneas a 1 línea, se mantiene centrado en el medio del bloque)
    const interlineadoProg = cfg.programa.interlineado || 1.25;
    const lineSpacing = progFontSize * interlineadoProg;
    ctx.textBaseline = 'middle';
    progLineas.forEach((lin, idx) => {
      const yLinea = progY + ((idx - ((progLineas.length - 1) / 2)) * lineSpacing);
      drawStyledText(ctx, lin, progDrawX, yLinea, progFontSize, cfg.programa.subrayado);
    });
    ctx.textBaseline = 'top';
    (ctx as any).letterSpacing = '0px';
  }

  // 3. Horas y créditos: Ancho máximo estandarizado y auto-escala
  if (cfg.horas.visible) {
    const horasX = (cfg.horas.x / 100) * canvasW;
    const horasY = (cfg.horas.y / 100) * canvasH;
    let maxHorasW = canvasW * ((isLandscape ? 25.0 : 18.5) / anchoA4Cm);
    if (cfg.horas.anchoMaximoCm && cfg.horas.anchoMaximoCm > 0) {
      maxHorasW = canvasW * (cfg.horas.anchoMaximoCm / anchoA4Cm);
    } else if (cfg.horas.anchoMaximo) {
      maxHorasW = canvasW * (cfg.horas.anchoMaximo / 100);
    }

    const fontHoras = obtenerFontFamily(cfg.horas.fuente, '"Segoe UI", Arial, sans-serif');
    const colorHoras = cfg.horas.color || '#000000';
    let fontSizeHoras = calcularTamanoPxCanvas(
      cfg.horas.tamanoFuente || (esDiploma ? 12 : 11),
      orientacion,
      canvasW
    );

    ctx.font = buildCanvasFont(fontSizeHoras, fontHoras, !!cfg.horas.negrita, !!cfg.horas.cursiva && fuenteSoportaCursiva(cfg.horas.fuente));
    let measuredHorasW = ctx.measureText(horasTexto).width;
    if (measuredHorasW > maxHorasW && maxHorasW > 0) {
      fontSizeHoras = Math.max(10, Math.floor(fontSizeHoras * (maxHorasW / measuredHorasW)));
      ctx.font = buildCanvasFont(fontSizeHoras, fontHoras, !!cfg.horas.negrita, !!cfg.horas.cursiva && fuenteSoportaCursiva(cfg.horas.fuente));
    }

    ctx.fillStyle = colorHoras;
    ctx.textAlign = cfg.horas.alineacion;
    drawStyledText(ctx, horasTexto, horasX, horasY, fontSizeHoras, cfg.horas.subrayado);
  }

  // 3.1. Créditos (Variable independiente): Ancho máximo estandarizado y auto-escala
  if (cfg.creditos?.visible && creditosTexto) {
    const credX = (cfg.creditos.x / 100) * canvasW;
    const credY = (cfg.creditos.y / 100) * canvasH;
    let maxCredW = canvasW * ((isLandscape ? 25.0 : 18.5) / anchoA4Cm);
    if (cfg.creditos.anchoMaximoCm && cfg.creditos.anchoMaximoCm > 0) {
      maxCredW = canvasW * (cfg.creditos.anchoMaximoCm / anchoA4Cm);
    } else if (cfg.creditos.anchoMaximo) {
      maxCredW = canvasW * (cfg.creditos.anchoMaximo / 100);
    }

    const fontCred = obtenerFontFamily(cfg.creditos.fuente, '"Segoe UI", Arial, sans-serif');
    const colorCred = cfg.creditos.color || '#000000';
    let fontSizeCred = calcularTamanoPxCanvas(
      cfg.creditos.tamanoFuente || (esDiploma ? 12 : 11),
      orientacion,
      canvasW
    );

    ctx.font = buildCanvasFont(fontSizeCred, fontCred, !!cfg.creditos.negrita, !!cfg.creditos.cursiva && fuenteSoportaCursiva(cfg.creditos.fuente));
    let measuredCredW = ctx.measureText(creditosTexto).width;
    if (measuredCredW > maxCredW && maxCredW > 0) {
      fontSizeCred = Math.max(10, Math.floor(fontSizeCred * (maxCredW / measuredCredW)));
      ctx.font = buildCanvasFont(fontSizeCred, fontCred, !!cfg.creditos.negrita, !!cfg.creditos.cursiva && fuenteSoportaCursiva(cfg.creditos.fuente));
    }

    ctx.fillStyle = colorCred;
    ctx.textAlign = cfg.creditos.alineacion;
    drawStyledText(ctx, creditosTexto, credX, credY, fontSizeCred, cfg.creditos.subrayado);
  }

  // 4. Código QR 1:1 estricto (ancho == alto)
  const qrBloqueado = codigoCert === 'EDUMIN-BLOQUEADO';
  if (cfg.qr.visible && !qrBloqueado) {
    const qrFinalSize = calcularTamanoPxCanvas(
      resolverTamanoQrPt(cfg.qr),
      orientacion,
      canvasW
    );

    const qrX = (cfg.qr.x / 100) * canvasW;
    const qrTop = (cfg.qr.y / 100) * canvasH;
    const qrPad = Math.round(canvasW * 0.0035);

    // Contenedor blanco para el QR (misma esquina superior izquierda y tamaño exacto que la vista previa)
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(qrX, qrTop, qrFinalSize, qrFinalSize, 8);
    ctx.fill();
    ctx.stroke();

    // Dibujar Código QR real y escaneable 1:1 conectado a la validación
    try {
      const qrTargetUrl = generarUrlQRValidacion(codigoCert);
      const qrDataUrl = await QRCode.toDataURL(qrTargetUrl, {
        margin: 0,
        errorCorrectionLevel: 'M',
        color: { dark: '#0f172a', light: '#ffffff' }
      });
      const qrImg = new Image();
      qrImg.crossOrigin = 'anonymous';
      qrImg.src = qrDataUrl;
      await new Promise<void>((resolve) => {
        qrImg.onload = () => resolve();
        qrImg.onerror = () => resolve();
      });
      ctx.drawImage(qrImg, qrX + qrPad, qrTop + qrPad, qrFinalSize - (qrPad * 2), qrFinalSize - (qrPad * 2));
    } catch (e) {
      console.error('Error dibujando QR en PDF:', e);
    }
  }

  // 5. Fecha de emisión con prefijo y formato puro configurable y auto-escala
  if (cfg.fecha.visible) {
    const fechaX = (cfg.fecha.x / 100) * canvasW;
    const fechaY = (cfg.fecha.y / 100) * canvasH;
    let maxFechaW = canvasW * ((isLandscape ? 10.0 : 15.0) / anchoA4Cm);
    if (cfg.fecha.anchoMaximoCm && cfg.fecha.anchoMaximoCm > 0) {
      maxFechaW = canvasW * (cfg.fecha.anchoMaximoCm / anchoA4Cm);
    } else if (cfg.fecha.anchoMaximo) {
      maxFechaW = canvasW * (cfg.fecha.anchoMaximo / 100);
    }

    const fontFecha = obtenerFontFamily(cfg.fecha.fuente, '"Segoe UI", Arial, sans-serif');
    const colorFecha = cfg.fecha.color || '#000000';
    let fontSizeFecha = calcularTamanoPxCanvas(
      cfg.fecha.tamanoFuente || 10,
      orientacion,
      canvasW
    );

    ctx.fillStyle = colorFecha;
    ctx.font = buildCanvasFont(fontSizeFecha, fontFecha, !!cfg.fecha.negrita, !!cfg.fecha.cursiva && fuenteSoportaCursiva(cfg.fecha.fuente));
    let measuredFechaW = ctx.measureText(fechaTextoFinal).width;
    if (measuredFechaW > maxFechaW && maxFechaW > 0) {
      fontSizeFecha = Math.max(9, Math.floor(fontSizeFecha * (maxFechaW / measuredFechaW)));
      ctx.font = buildCanvasFont(fontSizeFecha, fontFecha, !!cfg.fecha.negrita, !!cfg.fecha.cursiva && fuenteSoportaCursiva(cfg.fecha.fuente));
    }

    ctx.textAlign = cfg.fecha.alineacion;
    drawStyledText(ctx, fechaTextoFinal, fechaX, fechaY, fontSizeFecha, cfg.fecha.subrayado);
  }

  // 6. Código alfanumérico único: Puro texto con auto-escala
  if (cfg.codigo.visible) {
    const codX = (cfg.codigo.x / 100) * canvasW;
    const codY = (cfg.codigo.y / 100) * canvasH;
    let maxCodW = canvasW * ((isLandscape ? 10.0 : 15.0) / anchoA4Cm);
    if (cfg.codigo.anchoMaximoCm && cfg.codigo.anchoMaximoCm > 0) {
      maxCodW = canvasW * (cfg.codigo.anchoMaximoCm / anchoA4Cm);
    } else if (cfg.codigo.anchoMaximo) {
      maxCodW = canvasW * (cfg.codigo.anchoMaximo / 100);
    }

    const prefijoCod = cfg.codigo.textoPrefijo !== undefined ? cfg.codigo.textoPrefijo : 'CÓD.: ';
    const textoCod = `${prefijoCod}${codigoCert}`;
    const fontCod = obtenerFontFamily(cfg.codigo.fuente, '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif');
    const colorCod = cfg.codigo.color || '#000000';
    let fontSizeCod = calcularTamanoPxCanvas(
      cfg.codigo.tamanoFuente || 11,
      orientacion,
      canvasW
    );

    ctx.font = buildCanvasFont(fontSizeCod, fontCod, !!cfg.codigo.negrita, !!cfg.codigo.cursiva && fuenteSoportaCursiva(cfg.codigo.fuente));
    let measuredCodW = ctx.measureText(textoCod).width;
    if (measuredCodW > maxCodW && maxCodW > 0) {
      fontSizeCod = Math.max(9, Math.floor(fontSizeCod * (maxCodW / measuredCodW)));
      ctx.font = buildCanvasFont(fontSizeCod, fontCod, !!cfg.codigo.negrita, !!cfg.codigo.cursiva && fuenteSoportaCursiva(cfg.codigo.fuente));
    }

    ctx.textAlign = cfg.codigo.alineacion;
    ctx.fillStyle = colorCod;
    drawStyledText(ctx, textoCod, codX, codY, fontSizeCod, cfg.codigo.subrayado);
  }

  // Convertir canvas a JPEG de alta fidelidad (calidad 0.95)
  const jpegBlob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.95);
  });

  if (!jpegBlob) {
    throw new Error('Error al generar la imagen del certificado en canvas.');
  }

  const jpegArrayBuffer = await jpegBlob.arrayBuffer();
  const jpegBytes = new Uint8Array(jpegArrayBuffer);

  // Empaquetar en PDF A4 nativo
  const pdfBytes = empaquetarJpegEnPdfA4(jpegBytes, orientacion, canvasW, canvasH);
  const pdfBlob = new Blob([pdfBytes as any], { type: 'application/pdf' });

  // Disparar descarga directa en el navegador
  const docIdentificador = (data.dni || '').trim();
  const sufijoDoc = docIdentificador ? `_${docIdentificador}` : '';
  const fileNameFinal = nombreArchivo || `Certificado_${codigoCert}${sufijoDoc}.pdf`;
  const url = URL.createObjectURL(pdfBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileNameFinal;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Optimiza en el navegador una imagen de fondo antes de subirla a Supabase Storage:
 * - Redimensiona al tamaño óptimo para A4 (máx 2480px de ancho/alto)
 * - Comprime a WebP/JPEG con calidad balanceada (0.88 - 0.90)
 * - Reduce archivos pesados de 8MB a sólo ~350KB-600KB sin pérdida perceptible
 */
export async function optimizarImagenFondo(file: File): Promise<{ blob: Blob; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo de imagen.'));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagen corrupto o no reconocido.'));
      img.onload = () => {
        const MAX_DIM = 2480;
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;

        if (width > MAX_DIM || height > MAX_DIM) {
          if (width > height) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          } else {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Error al instanciar contexto de canvas.'));
          return;
        }

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/webp', 0.90);
        canvas.toBlob((blob) => {
          if (blob) {
            resolve({ blob, dataUrl });
          } else {
            reject(new Error('Error al exportar blob optimizado.'));
          }
        }, 'image/webp', 0.90);
      };
      img.src = e.target?.result as string;
    };
    reader.readAsDataURL(file);
  });
}
