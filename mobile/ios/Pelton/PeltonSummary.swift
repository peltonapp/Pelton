import Foundation

#if canImport(FoundationModels)
import FoundationModels
#endif

// The preview line the list can show for a mail, written by the language
// model that ships with the system (Apple Intelligence). The model runs on
// the device, so the mail's text goes nowhere. The iPhone app calls the
// pelton_ios_* functions from Go (internal/desktop/mobile_ios.go); the Mac
// app runs the same code in a small helper (scripts/macsummary). Go writes
// the instructions.

// what a summary attempt came to.
let summaryWritten: Int32 = 0
let summaryRefused: Int32 = 1
let summaryNotNow: Int32 = 2

private final class SummaryResult: @unchecked Sendable {
  var text: String?
  var status: Int32 = summaryNotNow
}

// the summary being written, so it can be stopped.
private final class RunningSummary: @unchecked Sendable {
  private let lock = NSLock()
  private var task: Task<Void, Never>?

  func set(_ next: Task<Void, Never>?) {
    lock.lock()
    task = next
    lock.unlock()
  }

  func cancel() {
    lock.lock()
    task?.cancel()
    lock.unlock()
  }
}

private let running = RunningSummary()

/// Whether the device has the on-device model and it is ready to use.
func summaryAvailable() -> Bool {
  #if canImport(FoundationModels)
  if #available(iOS 26.0, macOS 26.0, *) {
    if case .available = SystemLanguageModel.default.availability {
      return true
    }
  }
  #endif
  return false
}

/// Stops the summary that is being written; the call waiting for it returns
/// with nothing.
func stopSummary() {
  running.cancel()
}

/// Has the model answer a mail under the given instructions, and says
/// whether it wrote something (0), turned the mail down for good (1) or
/// could not answer right now (2). Waits for the model, so it is not for the
/// main thread.
func summarize(instructions: String, mail: String) -> (text: String?, status: Int32) {
  #if canImport(FoundationModels)
  if #available(iOS 26.0, macOS 26.0, *) {
    guard case .available = SystemLanguageModel.default.availability else {
      return (nil, summaryNotNow)
    }
    let result = SummaryResult()
    let done = DispatchSemaphore(value: 0)
    let task = Task.detached(priority: .utility) {
      do {
        // the model on the device itself, never one that runs elsewhere.
        let session = LanguageModelSession(model: SystemLanguageModel.default, instructions: instructions)
        let options = GenerationOptions(temperature: 0.2, maximumResponseTokens: 80)
        let response = try await session.respond(to: mail, options: options)
        if !Task.isCancelled {
          result.text = response.content.trimmingCharacters(in: .whitespacesAndNewlines)
          result.status = summaryWritten
        }
      } catch {
        // the error types differ between system versions; their case names
        // for a mail the model will never take do not.
        let reason = Mirror(reflecting: error).children.first?.label ?? ""
        let refused = ["guardrailViolation", "unsupportedLanguageOrLocale", "exceededContextWindowSize", "contextSizeExceeded", "refusal"]
        result.status = refused.contains(reason) && !Task.isCancelled ? summaryRefused : summaryNotNow
      }
      done.signal()
    }
    running.set(task)
    done.wait()
    running.set(nil)
    guard let text = result.text, !text.isEmpty else {
      return (nil, result.status)
    }
    return (text, result.status)
  }
  #endif
  return (nil, summaryNotNow)
}

@_cdecl("pelton_ios_summary_available")
public func peltonSummaryAvailable() -> Int32 {
  return summaryAvailable() ? 1 : 0
}

@_cdecl("pelton_ios_summarize_stop")
public func peltonSummarizeStop() {
  stopSummary()
}

/// The result is a C string the caller frees, or NULL with status saying why.
@_cdecl("pelton_ios_summarize")
public func peltonSummarize(
  _ instructions: UnsafePointer<CChar>, _ mail: UnsafePointer<CChar>, _ status: UnsafeMutablePointer<Int32>
) -> UnsafeMutablePointer<CChar>? {
  let result = summarize(instructions: String(cString: instructions), mail: String(cString: mail))
  status.pointee = result.status
  guard let text = result.text else {
    return nil
  }
  return strdup(text)
}
