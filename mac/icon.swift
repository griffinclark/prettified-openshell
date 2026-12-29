// Draws the app's icon into an .iconset folder: swift icon.swift <folder>
import AppKit

func color(_ hex: Int) -> NSColor {
    NSColor(
        srgbRed: CGFloat(hex >> 16) / 255, green: CGFloat(hex >> 8 & 0xff) / 255,
        blue: CGFloat(hex & 0xff) / 255, alpha: 1)
}

/// A shell in a box that has one opening, on a canvas of 1024 points.
func draw() {
    let tile = NSBezierPath(
        roundedRect: NSRect(x: 100, y: 100, width: 824, height: 824), xRadius: 186, yRadius: 186)
    NSGradient(colors: [color(0x2f8088), color(0x18323b), color(0x35292f)])!.draw(in: tile, angle: -60)

    let box = NSBezierPath()
    box.move(to: NSPoint(x: 730, y: 600))
    box.line(to: NSPoint(x: 730, y: 680))
    box.appendArc(withCenter: NSPoint(x: 680, y: 680), radius: 50, startAngle: 0, endAngle: 90)
    box.appendArc(withCenter: NSPoint(x: 344, y: 680), radius: 50, startAngle: 90, endAngle: 180)
    box.appendArc(withCenter: NSPoint(x: 344, y: 344), radius: 50, startAngle: 180, endAngle: 270)
    box.appendArc(withCenter: NSPoint(x: 680, y: 344), radius: 50, startAngle: 270, endAngle: 360)
    box.line(to: NSPoint(x: 730, y: 424))
    box.lineWidth = 44
    box.lineCapStyle = .round
    color(0xeef2f2).setStroke()
    box.stroke()

    let prompt = NSBezierPath()
    prompt.move(to: NSPoint(x: 410, y: 590))
    prompt.line(to: NSPoint(x: 488, y: 512))
    prompt.line(to: NSPoint(x: 410, y: 434))
    prompt.lineWidth = 44
    prompt.lineCapStyle = .round
    prompt.lineJoinStyle = .round
    prompt.stroke()

    color(0xff6a3d).setFill()
    NSBezierPath(ovalIn: NSRect(x: 690, y: 472, width: 80, height: 80)).fill()
}

let folder = URL(fileURLWithPath: CommandLine.arguments[1])
try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
for size in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let pixels = size * scale
        let image = NSBitmapImageRep(
            bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels, bitsPerSample: 8,
            samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
            bytesPerRow: 0, bitsPerPixel: 0)!
        let context = NSGraphicsContext(bitmapImageRep: image)!
        NSGraphicsContext.current = context
        context.cgContext.scaleBy(x: CGFloat(pixels) / 1024, y: CGFloat(pixels) / 1024)
        draw()
        let name = "icon_\(size)x\(size)\(scale == 2 ? "@2x" : "").png"
        try image.representation(using: .png, properties: [:])!
            .write(to: folder.appendingPathComponent(name))
    }
}
