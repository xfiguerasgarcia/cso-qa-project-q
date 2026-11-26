import Cocoa
import Vision

let args = CommandLine.arguments.dropFirst()
guard !args.isEmpty else { exit(1) }
for path in args {
    guard let image = NSImage(contentsOfFile: path),
          let data = image.tiffRepresentation,
          let bitmap = NSBitmapImageRep(data: data),
          let cgImage = bitmap.cgImage else { continue }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    request.recognitionLanguages = ["en-US", "zh-Hans"]
    let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
    try? handler.perform([request])
    print("===== \(path) =====")
    let observations = (request.results ?? []).sorted {
        let a = $0.boundingBox
        let b = $1.boundingBox
        return abs(a.origin.y - b.origin.y) > 0.015 ? a.origin.y > b.origin.y : a.origin.x < b.origin.x
    }
    for result in observations {
        if let candidate = result.topCandidates(1).first { print(candidate.string) }
    }
}
