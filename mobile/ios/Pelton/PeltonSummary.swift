import Foundation

#if canImport(FoundationModels)
import FoundationModels
#endif

// The preview line the phone's list can show for a mail, written by the
// language model that ships with iOS (Apple Intelligence). The model runs on
// the phone, so the mail's text goes nowhere. Called from Go
// (internal/desktop/mobile_ios.go).

private let summaryInstructions = """
You write the preview line a mail app shows under a mail's subject. \
Say in one sentence of at most 25 words what the mail tells or asks its reader. \
Write in the language the mail is written in. \
Give the sentence only: no greeting, no quotation marks, no label in front, \
and do not begin with "This mail" or "The sender".
"""

// what a summary attempt came to, as pelton_ios_summarize reports it.
private let summaryWritten: Int32 = 0
private let summaryRefused: Int32 = 1
private let summaryNotNow: Int32 = 2

private final class SummaryResult: @unchecked Sendable {
  var text: String?
  var status: Int32 = summaryNotNow
}

/// 1 when the phone has the on-device model and it is ready to use.
@_cdecl("pelton_ios_summary_available")
public func peltonSummaryAvailable() -> Int32 {
  #if canImport(FoundationModels)
  if #available(iOS 26.0, *) {
    if case .available = SystemLanguageModel.default.availability {
      return 1
    }
  }
  #endif
  return 0
}

/// Writes the preview line for a mail. The result is a C string the caller
/// frees, or NULL with status saying whether the model turned the mail down
/// for good (1) or could not answer right now (2). Waits for the model, so
/// it is not for the main thread.
@_cdecl("pelton_ios_summarize")
public func peltonSummarize(_ mail: UnsafePointer<CChar>, _ status: UnsafeMutablePointer<Int32>) -> UnsafeMutablePointer<CChar>? {
  status.pointee = summaryNotNow
  #if canImport(FoundationModels)
  if #available(iOS 26.0, *) {
    guard case .available = SystemLanguageModel.default.availability else {
      return nil
    }
    let prompt = String(cString: mail)
    let result = SummaryResult()
    let done = DispatchSemaphore(value: 0)
    Task.detached(priority: .utility) {
      do {
        // the model on the phone itself, never one that runs elsewhere.
        let session = LanguageModelSession(model: SystemLanguageModel.default, instructions: summaryInstructions)
        let options = GenerationOptions(temperature: 0.2, maximumResponseTokens: 80)
        let response = try await session.respond(to: prompt, options: options)
        result.text = response.content.trimmingCharacters(in: .whitespacesAndNewlines)
        result.status = summaryWritten
      } catch {
        // the error types differ between iOS 26 and 27; their case names for
        // a mail the model will never take do not.
        let reason = Mirror(reflecting: error).children.first?.label ?? ""
        let refused = ["guardrailViolation", "unsupportedLanguageOrLocale", "exceededContextWindowSize", "contextSizeExceeded", "refusal"]
        result.status = refused.contains(reason) ? summaryRefused : summaryNotNow
      }
      done.signal()
    }
    done.wait()
    status.pointee = result.status
    guard let text = result.text, !text.isEmpty else {
      return nil
    }
    return strdup(text)
  }
  #endif
  return nil
}
