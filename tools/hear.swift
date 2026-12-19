// macOSの音声認識（SpeechAnalyzer）で、標準入力の音を文字にして標準出力へ1行ずつJSONで書く。
// 入力は16kHz、16ビット、モノラルのPCM。出力は{"final":確定したか,"text":"文"}。macOS 26以降で動く。
// ビルド: swiftc -O tools/hear.swift -o tools/hear
import AVFAudio
import Foundation
import Speech

// ターミナルに出す文言は、LC_ALLかLANGがjaで始まれば日本語、それ以外は英語にする
let env = ProcessInfo.processInfo.environment
let ja = ([env["LC_ALL"], env["LANG"]].compactMap { $0 }.first { !$0.isEmpty } ?? "").hasPrefix("ja")
func say(_ jaText: String, _ enText: String) -> String { ja ? jaText : enText }

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(1)
}

func write(final: Bool, text: String) {
    let line = try! JSONSerialization.data(withJSONObject: ["final": final, "text": text])
    FileHandle.standardOutput.write(line + Data("\n".utf8))
}

let locale = Locale(identifier: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "ja-JP")
let transcriber = SpeechTranscriber(locale: locale, preset: .progressiveTranscription)
// 認識のモデルが入っていなければ、ここでダウンロードする
if let request = try await AssetInventory.assetInstallationRequest(supporting: [transcriber]) {
    FileHandle.standardError.write(Data((say("認識のモデルをダウンロードしています", "Downloading the speech recognition model") + "\n").utf8))
    try await request.downloadAndInstall()
}
let analyzer = SpeechAnalyzer(modules: [transcriber])
guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [transcriber]) else {
    fail(say("認識に使える音の形式がありません", "No audio format is available for recognition"))
}
guard let source = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: true),
    let converter = AVAudioConverter(from: source, to: format)
else { fail(say("音の形式を変換できません", "Cannot convert the audio format")) }

try await analyzer.prepareToAnalyze(in: format)
let (stream, input) = AsyncStream<AnalyzerInput>.makeStream()
try await analyzer.start(inputSequence: stream)
write(final: false, text: "")

// 標準入力の音を認識の形式に変換して渡す。標準入力が閉じたら終わる
let reader = Thread {
    let stdin = FileHandle.standardInput
    var rest = Data()
    while true {
        let data = stdin.availableData
        if data.isEmpty { break }
        rest.append(data)
        let frames = rest.count / 2
        if frames == 0 { continue }
        guard let buffer = AVAudioPCMBuffer(pcmFormat: source, frameCapacity: AVAudioFrameCount(frames)) else { continue }
        buffer.frameLength = AVAudioFrameCount(frames)
        rest.withUnsafeBytes { bytes in
            buffer.int16ChannelData![0].update(from: bytes.bindMemory(to: Int16.self).baseAddress!, count: frames)
        }
        rest = rest.subdata(in: frames * 2..<rest.count)
        let capacity = AVAudioFrameCount(Double(frames) * format.sampleRate / source.sampleRate) + 64
        guard let output = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else { continue }
        nonisolated(unsafe) var pending: AVAudioPCMBuffer? = buffer
        let status = converter.convert(to: output, error: nil) { _, state in
            guard let next = pending else {
                state.pointee = .noDataNow
                return nil
            }
            pending = nil
            state.pointee = .haveData
            return next
        }
        if status != .error && output.frameLength > 0 { input.yield(AnalyzerInput(buffer: output)) }
    }
    input.finish()
}
reader.start()

Task {
    for try await result in transcriber.results {
        let text = String(result.text.characters).trimmingCharacters(in: .whitespacesAndNewlines)
        if !text.isEmpty { write(final: result.isFinal, text: text) }
    }
}
try await analyzer.finalizeAndFinishThroughEndOfInput()
// 最後の結果を書き終えるのを少し待つ
try await Task.sleep(for: .milliseconds(300))
