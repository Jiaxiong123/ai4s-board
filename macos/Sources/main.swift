import Cocoa
import WebKit

// 应用装在本机，启动时复用仓库里的 start.command。仓库在哪由 build.command 写进 Info.plist 的 AI4SBoardRoot。
let boardRoot = (Bundle.main.object(forInfoDictionaryKey: "AI4SBoardRoot") as? String) ?? ""
let siteURL = URL(string: "http://127.0.0.1:3000/")!

@main
struct AppMain {
    static func main() {
        let app = NSApplication.shared
        let delegate = AppDelegate()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        app.run()
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate {
    let window = NSWindow(
        contentRect: NSRect(x: 0, y: 0, width: 1280, height: 840),
        styleMask: [.titled, .closable, .miniaturizable, .resizable],
        backing: .buffered,
        defer: false
    )
    let webView = WKWebView(frame: .zero)
    let status = NSTextField(wrappingLabelWithString: "正在启动")
    var booting = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        window.title = "AI4S 看板"
        window.minSize = NSSize(width: 880, height: 600)
        window.center()
        window.backgroundColor = .windowBackgroundColor
        status.font = NSFont.systemFont(ofSize: 16)
        status.alignment = .center
        status.maximumNumberOfLines = 0
        status.translatesAutoresizingMaskIntoConstraints = false
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        buildMenu()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        showStatus("正在启动")
        boot()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func buildMenu() {
        let main = NSMenu()
        NSApp.mainMenu = main

        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "关于 AI4S 看板", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(item("AI 模型设置…", #selector(openSettings(_:)), ",", self))
        appMenu.addItem(.separator())
        let quit = appMenu.addItem(withTitle: "退出 AI4S 看板", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        quit.target = NSApp
        let appItem = NSMenuItem()
        appItem.submenu = appMenu
        appMenu.title = "AI4S 看板"
        main.addItem(appItem)

        let editMenu = NSMenu(title: "编辑")
        editMenu.addItem(item("撤销", Selector(("undo:")), "z"))
        let redo = item("重做", Selector(("redo:")), "Z")
        redo.keyEquivalentModifierMask = [.command, .shift]
        editMenu.addItem(redo)
        editMenu.addItem(.separator())
        editMenu.addItem(item("剪切", #selector(NSText.cut(_:)), "x"))
        editMenu.addItem(item("拷贝", #selector(NSText.copy(_:)), "c"))
        editMenu.addItem(item("粘贴", #selector(NSText.paste(_:)), "v"))
        editMenu.addItem(item("全选", #selector(NSText.selectAll(_:)), "a"))
        let editItem = NSMenuItem()
        editItem.submenu = editMenu
        main.addItem(editItem)

        let pageMenu = NSMenu(title: "看板")
        pageMenu.addItem(item("后退", #selector(goBack(_:)), "[", self))
        pageMenu.addItem(item("前进", #selector(goForward(_:)), "]", self))
        pageMenu.addItem(item("刷新", #selector(reloadPage(_:)), "r", self))
        pageMenu.addItem(item("关闭窗口", #selector(NSWindow.performClose(_:)), "w"))
        let pageItem = NSMenuItem()
        pageItem.submenu = pageMenu
        main.addItem(pageItem)

        let collectMenu = NSMenu(title: "采集")
        collectMenu.addItem(item("停止采集并退出", #selector(stopAndQuit(_:)), "", self))
        let collectItem = NSMenuItem()
        collectItem.submenu = collectMenu
        main.addItem(collectItem)
    }

    func item(_ title: String, _ action: Selector, _ key: String, _ target: AnyObject? = nil, _ mask: NSEvent.ModifierFlags = .command) -> NSMenuItem {
        let menuItem = NSMenuItem(title: title, action: action, keyEquivalent: key)
        menuItem.keyEquivalentModifierMask = mask
        menuItem.target = target
        return menuItem
    }

    func showStatus(_ text: String) {
        webView.removeFromSuperview()
        let host = NSView(frame: window.contentView?.bounds ?? .zero)
        host.autoresizingMask = [.width, .height]
        host.addSubview(status)
        status.stringValue = text
        NSLayoutConstraint.activate([
            status.centerXAnchor.constraint(equalTo: host.centerXAnchor),
            status.centerYAnchor.constraint(equalTo: host.centerYAnchor),
            status.widthAnchor.constraint(lessThanOrEqualTo: host.widthAnchor, constant: -80),
        ])
        window.contentView = host
    }

    func showBoard() {
        webView.frame = window.contentView?.bounds ?? .zero
        webView.autoresizingMask = [.width, .height]
        window.contentView = webView
        if webView.url == nil { webView.load(URLRequest(url: siteURL)) }
    }

    func boot() {
        guard !booting else { return }
        booting = true
        Task.detached { [weak self] in
            guard let self else { return }
            if await self.siteIsUp() {
                await MainActor.run { self.showBoard(); self.booting = false }
                return
            }
            if let problem = self.boardProblem() {
                await MainActor.run { self.showStatus(problem); self.booting = false }
                return
            }
            await MainActor.run { self.showStatus("正在启动") }
            let (code, output) = self.runScript("\(boardRoot)/start.command")
            var reached = false
            if code == 0 {
                for _ in 0..<90 {
                    if await self.siteIsUp() { reached = true; break }
                    try? await Task.sleep(nanoseconds: 1_000_000_000)
                }
            }
            let tail = output.split(separator: "\n").suffix(24).joined(separator: "\n")
            let started = reached
            await MainActor.run {
                self.booting = false
                if started { self.showBoard() }
                else if code == 0 {
                    self.showStatus("启动脚本已经结束，但 http://127.0.0.1:3000 没有响应。\n\n\(tail.isEmpty ? "没有输出。" : tail)")
                } else {
                    self.showStatus("启动失败（退出码 \(code)）。\n\n\(tail.isEmpty ? "没有输出。" : tail)")
                }
            }
        }
    }

    /// 项目所在的磁盘没接上、项目搬走了，或系统还没允许这个应用读外接卷。不碰界面，启动线程也能调用。
    nonisolated func boardProblem() -> String? {
        var isDir: ObjCBool = false
        if !FileManager.default.fileExists(atPath: boardRoot, isDirectory: &isDir) || !isDir.boolValue {
            return "找不到看板项目 \(boardRoot)。项目在外接磁盘上的话请先接上；项目搬了位置，就在新位置重新运行 macos/build.command。"
        }
        let start = "\(boardRoot)/start.command"
        if (try? String(contentsOfFile: start, encoding: .utf8)) == nil {
            return "读不到 \(boardRoot)。请在「系统设置 → 隐私与安全性」里允许「AI4S 看板」访问外接卷，然后重新打开。"
        }
        return nil
    }

    func siteIsUp() async -> Bool {
        var request = URLRequest(url: siteURL, timeoutInterval: 2)
        request.httpMethod = "GET"
        do {
            let (_, response) = try await URLSession.shared.data(for: request)
            let code = (response as? HTTPURLResponse)?.statusCode ?? 0
            return (200..<500).contains(code)
        } catch {
            return false
        }
    }

    /// 启动和停止脚本会跑几十秒。放在后台线程，窗口上的「正在启动」才不会卡住。
    nonisolated func runScript(_ path: String) -> (Int32, String) {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/bin/bash")
        process.arguments = [path]
        process.currentDirectoryURL = URL(fileURLWithPath: boardRoot)
        let pipe = Pipe()
        process.standardOutput = pipe
        process.standardError = pipe
        do { try process.run() } catch {
            return (1, "无法执行 \(path)：\(error.localizedDescription)")
        }
        process.waitUntilExit()
        let data = pipe.fileHandleForReading.readDataToEndOfFile()
        return (process.terminationStatus, String(data: data, encoding: .utf8) ?? "")
    }

    @objc func openSettings(_ sender: Any?) { if webView.url != nil { webView.load(URLRequest(url: siteURL.appendingPathComponent("settings"))) } }
    @objc func goBack(_ sender: Any?) { webView.goBack() }
    @objc func goForward(_ sender: Any?) { webView.goForward() }
    @objc func reloadPage(_ sender: Any?) { if webView.url == nil { boot() } else { webView.reload() } }

    @objc func stopAndQuit(_ sender: Any?) {
        if let problem = boardProblem() {
            showStatus(problem)
            return
        }
        let (code, output) = runScript("\(boardRoot)/stop.command")
        if code != 0 {
            let tail = output.split(separator: "\n").suffix(12).joined(separator: "\n")
            showStatus("停止采集失败（退出码 \(code)）。\n\n\(tail)")
            return
        }
        NSApp.terminate(nil)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if navigationAction.navigationType == .linkActivated, let url = navigationAction.request.url, opensOutside(url) {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        if navigationAction.targetFrame == nil, let url = navigationAction.request.url, opensOutside(url) {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let url = navigationAction.request.url else { return nil }
        if opensOutside(url) { NSWorkspace.shared.open(url) }
        else { webView.load(URLRequest(url: url)) }
        return nil
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let ns = error as NSError
        if ns.domain == NSURLErrorDomain && ns.code == NSURLErrorCancelled { return }
        showStatus("页面没有打开。\n\n\(ns.localizedDescription)")
    }

    func opensOutside(_ url: URL) -> Bool {
        guard let host = url.host?.lowercased() else { return false }
        return host != "127.0.0.1" && host != "localhost"
    }
}
