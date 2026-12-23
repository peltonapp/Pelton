import Foundation

// pelton-summarize is the small program the Mac app keeps beside itself to
// write preview summaries with the Mac's own language model. The model's
// framework is Swift only, which the app itself is not; the code that talks
// to it is the iPhone app's (mobile/ios/Pelton/PeltonSummary.swift).
//
// "pelton-summarize --available" exits 0 when the model is ready. Without
// arguments it answers requests on standard input, one JSON object a line,
// {"instructions": "...", "mail": "..."}, each with one line
// {"status": 0, "text": "..."}. It ends when its input does, and stopping a
// summary is ending the program.

struct Request: Decodable {
  let instructions: String
  let mail: String
}

struct Reply: Encodable {
  let status: Int32
  let text: String
}

func answer(_ reply: Reply) {
  var line = (try? JSONEncoder().encode(reply)) ?? Data("{\"status\":2,\"text\":\"\"}".utf8)
  line.append(0x0A)
  FileHandle.standardOutput.write(line)
}

if CommandLine.arguments.contains("--available") {
  exit(summaryAvailable() ? 0 : 1)
}

while let line = readLine(strippingNewline: true) {
  guard let request = try? JSONDecoder().decode(Request.self, from: Data(line.utf8)) else {
    answer(Reply(status: summaryNotNow, text: ""))
    continue
  }
  let result = summarize(instructions: request.instructions, mail: request.mail)
  answer(Reply(status: result.status, text: result.text ?? ""))
}
