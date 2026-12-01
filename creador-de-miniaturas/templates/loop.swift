// loop.swift — vista previa animada para compartir (og:video): un MP4 H.264 en loop, sin audio, y su imagen fija.
//
//   loop spec.json   (compílalo con: swiftc -O loop.swift -o loop)
//
// spec.json:
//   video, poster          rutas de salida (.mp4 y .jpg)
//   width, height, fps     1200 × 630 a 60 fps por defecto
//   slides [rutas]         fotos en orden; con una sola, acercamiento suave de ida y vuelta; con varias, cada una se
//                          desliza despacio y pasa a la siguiente con un fundido (la última regresa a la primera)
//   hold, fade             segundos por foto (2.0) y del fundido (0.6)
//   posterSource           imagen para la versión fija (si falta, el primer cuadro del loop)
//   title, subtitle        texto encima (opcional), sobre un degradado inferior
//   fonts                  {"titulo", "mono", "sub"}: nombres PostScript de las fuentes del sitio
//                          (por omisión Geist-SemiBold, GeistMono-Medium y Geist-Regular)
//   typewriter             el título se escribe letra por letra, se queda y se borra antes de volver a empezar
//   duration               duración con una sola foto o con typewriter sin fotos (8 s)
//
// Viene de TheElectroclassics/angelesq-2027 (tools/loop.swift). El loop no tiene corte visible: el último cuadro
// empata con el primero. Lo usa scripts/loop.mjs de esta skill, que guarda en caché
// el resultado y solo vuelve a generarlo si cambian las fotos o el texto.

import AVFoundation
import CoreText
import Foundation
import ImageIO
import UniformTypeIdentifiers

struct Spec: Decodable {
  var video: String
  var poster: String
  var width: Int?
  var height: Int?
  var fps: Int?
  var slides: [String]
  var hold: Double?
  var fade: Double?
  var posterSource: String?
  var title: String?
  var subtitle: String?
  var typewriter: Bool?
  var duration: Double?
  var fonts: [String: String]?
}

func fail(_ message: String) -> Never {
  FileHandle.standardError.write(Data("loop: \(message)\n".utf8))
  exit(1)
}

guard CommandLine.arguments.count == 2,
  let data = FileManager.default.contents(atPath: CommandLine.arguments[1]),
  let spec = try? JSONDecoder().decode(Spec.self, from: data)
else { fail("uso: loop spec.json") }

let W = spec.width ?? 1200, H = spec.height ?? 630, fps = spec.fps ?? 60
let hold = spec.hold ?? 2.0, fade = spec.fade ?? 0.6
let srgb = CGColorSpace(name: CGColorSpace.sRGB)!

func load(_ file: String, max: Int = 2600) -> CGImage {
  guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: file) as CFURL, nil),
    let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: max,
    ] as CFDictionary)
  else { fail("no pude leer \(file)") }
  return image
}

let slides = spec.slides.map { load($0) }
let period = hold
let duration: Double = slides.count > 1 ? Double(slides.count) * period : (spec.duration ?? 8)
let frames = Int((duration * Double(fps)).rounded())

// ───── Fotos ─────

/// Dibuja la foto cubriendo el cuadro. `pan` 0…1 la desliza de izquierda a derecha; `zoom` ≥ 1 la acerca al centro.
func drawPhoto(_ image: CGImage, in ctx: CGContext, pan: Double?, zoom: Double, alpha: Double) {
  let over = pan == nil ? 1.0 : 1.08
  let scale = max(Double(W) / Double(image.width), Double(H) / Double(image.height)) * over * zoom
  let w = Double(image.width) * scale, h = Double(image.height) * scale
  let x = pan.map { -(w - Double(W)) * $0 } ?? -(w - Double(W)) / 2
  ctx.saveGState()
  ctx.setAlpha(alpha)
  ctx.interpolationQuality = .high
  ctx.draw(image, in: CGRect(x: x, y: -(h - Double(H)) / 2, width: w, height: h))
  ctx.restoreGState()
}

func drawSlides(_ ctx: CGContext, at t: Double) {
  ctx.setFillColor(CGColor(gray: 0, alpha: 1))
  ctx.fill(CGRect(x: 0, y: 0, width: W, height: H))
  if slides.isEmpty { return }
  if slides.count == 1 {
    // Ida y vuelta con coseno: empieza y termina en el mismo punto, sin salto.
    let zoom = 1 + 0.05 * (1 - cos(2 * Double.pi * t / duration)) / 2
    drawPhoto(slides[0], in: ctx, pan: nil, zoom: zoom, alpha: 1)
    return
  }
  // Cada foto se ve de k·P a (k+1)·P − F y luego se funde con la siguiente. Su recorrido dura P + F y empieza F antes,
  // cuando aparece; así, al llegar al final, la primera foto vuelve exactamente al punto del cuadro inicial.
  let k = Int(t / period) % slides.count
  let local = t - Double(Int(t / period)) * period
  drawPhoto(slides[k], in: ctx, pan: (local + fade) / (period + fade), zoom: 1, alpha: 1)
  let fadeStart = period - fade
  if local > fadeStart {
    let next = (k + 1) % slides.count
    let a = (local - fadeStart) / fade
    drawPhoto(slides[next], in: ctx, pan: (local - fadeStart) / (period + fade), zoom: 1, alpha: a * a * (3 - 2 * a))
  }
}

// ───── Texto ─────

func font(_ name: String, _ size: CGFloat) -> CTFont {
  let f = CTFontCreateWithName(name as CFString, size, nil)
  if (CTFontCopyPostScriptName(f) as String) != name { fail("falta la fuente \(name): instálala o pasa otra en spec.fonts") }
  return f
}

func line(_ text: String, _ font: CTFont, alpha: CGFloat, kern: CGFloat) -> CTLine {
  let attrs: [NSAttributedString.Key: Any] = [
    NSAttributedString.Key(kCTFontAttributeName as String): font,
    NSAttributedString.Key(kCTForegroundColorAttributeName as String): CGColor(gray: 1, alpha: alpha),
    NSAttributedString.Key(kCTKernAttributeName as String): kern,
  ]
  return CTLineCreateWithAttributedString(NSAttributedString(string: text, attributes: attrs))
}

let margin: CGFloat = 64
let typewriter = spec.typewriter ?? false
// El título se achica si no cabe a lo ancho.
let titleFont: CTFont? = spec.title.map { title in
  let name = typewriter ? (spec.fonts?["mono"] ?? "GeistMono-Medium") : (spec.fonts?["titulo"] ?? "Geist-SemiBold")
  var size: CGFloat = typewriter ? 72 : 60
  while size > 28,
    CTLineGetTypographicBounds(line(title, font(name, size), alpha: 1, kern: 0), nil, nil, nil) > Double(CGFloat(W) - 2 * margin)
  { size -= 2 }
  return font(name, size)
}
let subFont = font(spec.fonts?["sub"] ?? "Geist-Regular", 28)

func drawScrim(_ ctx: CGContext) {
  let gradient = CGGradient(colorsSpace: srgb, colors: [CGColor(gray: 0, alpha: 0.72), CGColor(gray: 0, alpha: 0)] as CFArray, locations: [0, 1])!
  ctx.drawLinearGradient(gradient, start: .zero, end: CGPoint(x: 0, y: 300), options: [])
}

/// `chars`: cuántas letras del título se ven (nil = todas); `cursor`: el bloque del typewriter.
func drawText(_ ctx: CGContext, chars: Int? = nil, cursor: Bool = false) {
  guard spec.title != nil || spec.subtitle != nil else { return }
  drawScrim(ctx)
  var y: CGFloat = 56
  if let subtitle = spec.subtitle {
    ctx.textPosition = CGPoint(x: margin, y: y)
    CTLineDraw(line(subtitle, subFont, alpha: 0.78, kern: 0.2), ctx)
    y += 28 + 18
  }
  guard let title = spec.title, let titleFont else { return }
  let shown = chars.map { String(title.prefix($0)) } ?? title
  let kern: CGFloat = typewriter ? 0 : -CTFontGetSize(titleFont) * 0.02
  let l = line(shown, titleFont, alpha: 1, kern: kern)
  ctx.textPosition = CGPoint(x: margin - 2, y: y)
  CTLineDraw(l, ctx)
  if cursor {
    let advance = CGFloat(CTLineGetTypographicBounds(l, nil, nil, nil))
    let size = CTFontGetSize(titleFont)
    ctx.setFillColor(CGColor(gray: 1, alpha: 0.9))
    ctx.fill(CGRect(x: margin - 2 + advance + size * 0.08, y: y - size * 0.12, width: size * 0.5, height: size * 0.92))
  }
}

/// Typewriter: escribe, se queda, borra y vuelve a empezar. Mientras escribe o borra el cursor está fijo; quieto, parpadea.
func typewriterState(at t: Double) -> (chars: Int, cursor: Bool) {
  let count = spec.title?.count ?? 0
  let start = 0.5, type = 0.1, erase = 0.045, tail = 0.6
  let typed = start + Double(count) * type
  let eraseStart = duration - tail - Double(count) * erase
  let blink = Int(t / 0.5) % 2 == 0
  if t < start { return (0, blink) }
  if t < typed { return (min(count, Int((t - start) / type) + 1), true) }
  if t < eraseStart { return (count, blink) }
  if t < duration - tail { return (max(0, count - Int((t - eraseStart) / erase) - 1), true) }
  return (0, blink)
}

// El texto fijo se dibuja una sola vez y se reutiliza en cada cuadro.
let staticText: CGImage? = {
  guard !typewriter, spec.title != nil || spec.subtitle != nil else { return nil }
  let ctx = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: 0, space: srgb,
    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  drawText(ctx)
  return ctx.makeImage()
}()

func drawFrame(_ ctx: CGContext, at t: Double) {
  drawSlides(ctx, at: t)
  if let staticText {
    ctx.draw(staticText, in: CGRect(x: 0, y: 0, width: W, height: H))
  } else if typewriter {
    let s = typewriterState(at: t)
    drawText(ctx, chars: s.chars, cursor: s.cursor)
  }
}

// ───── Video ─────

let videoURL = URL(fileURLWithPath: spec.video)
try? FileManager.default.removeItem(at: videoURL)
let writer = try! AVAssetWriter(outputURL: videoURL, fileType: .mp4)
writer.shouldOptimizeForNetworkUse = true // moov al principio: empieza a reproducirse antes de bajarse completo
let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
  AVVideoCodecKey: AVVideoCodecType.h264,
  AVVideoWidthKey: W,
  AVVideoHeightKey: H,
  AVVideoColorPropertiesKey: [
    AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
    AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
    AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
  ],
  AVVideoCompressionPropertiesKey: [
    AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
    AVVideoAverageBitRateKey: 1_300_000,
    AVVideoExpectedSourceFrameRateKey: fps,
    AVVideoMaxKeyFrameIntervalKey: fps * 2,
    AVVideoAllowFrameReorderingKey: true,
  ],
])
input.expectsMediaDataInRealTime = false
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
  kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
  kCVPixelBufferWidthKey as String: W,
  kCVPixelBufferHeightKey as String: H,
])
writer.add(input)
guard writer.startWriting() else { fail("no pude escribir \(spec.video): \(writer.error?.localizedDescription ?? "")") }
writer.startSession(atSourceTime: .zero)

for i in 0..<frames {
  while !input.isReadyForMoreMediaData { usleep(1000) }
  var buffer: CVPixelBuffer?
  CVPixelBufferPoolCreatePixelBuffer(nil, adaptor.pixelBufferPool!, &buffer)
  guard let buffer else { fail("sin memoria para el cuadro \(i)") }
  CVPixelBufferLockBaseAddress(buffer, [])
  let ctx = CGContext(data: CVPixelBufferGetBaseAddress(buffer), width: W, height: H, bitsPerComponent: 8,
    bytesPerRow: CVPixelBufferGetBytesPerRow(buffer), space: srgb,
    bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
  drawFrame(ctx, at: Double(i) / Double(fps))
  CVPixelBufferUnlockBaseAddress(buffer, [])
  adaptor.append(buffer, withPresentationTime: CMTime(value: CMTimeValue(i), timescale: CMTimeScale(fps)))
}
input.markAsFinished()
let done = DispatchSemaphore(value: 0)
writer.finishWriting { done.signal() }
done.wait()
if writer.status != .completed { fail("falló el video: \(writer.error?.localizedDescription ?? "")") }

// ───── Imagen fija ─────
// Para quien no reproduce video (WhatsApp, X, correo): la imagen indicada o el primer cuadro, con el texto completo.

let posterCtx = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: 0, space: srgb,
  bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
if let source = spec.posterSource {
  posterCtx.setFillColor(CGColor(gray: 0, alpha: 1))
  posterCtx.fill(CGRect(x: 0, y: 0, width: W, height: H))
  drawPhoto(load(source), in: posterCtx, pan: nil, zoom: 1, alpha: 1)
} else {
  drawSlides(posterCtx, at: 0)
}
drawText(posterCtx)
let posterURL = URL(fileURLWithPath: spec.poster) as CFURL
guard let dest = CGImageDestinationCreateWithURL(posterURL, UTType.jpeg.identifier as CFString, 1, nil) else { fail("no pude escribir \(spec.poster)") }
CGImageDestinationAddImage(dest, posterCtx.makeImage()!, [kCGImageDestinationLossyCompressionQuality: 0.85] as CFDictionary)
if !CGImageDestinationFinalize(dest) { fail("no pude escribir \(spec.poster)") }
