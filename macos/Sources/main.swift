import Cocoa
import WebKit

// 应用装在本机，启动时复用仓库里的 start.command。仓库在哪由 build.command 写进 Info.plist 的 AI4SBoardRoot。
let boardRoot = (Bundle.main.object(forInfoDictionaryKey: "AI4SBoardRoot") as? String) ?? ""
let siteURL = URL(string: "http://127.0.0.1:3000/")!
// start.command 拉起的四个进程：名字（logs/<名字>.pid）、给人看的名字。
let parts = [
    ("proxy", "网络代理"),
    ("api", "接口"),
    ("worker", "后台采集"),
    ("web", "网站"),
]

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

final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate {
    let window = NSWindow(
        contentRect: NSRect(x: 0, y: 0, width: 1280, height: 840),
        styleMask: [.titled, .closable, .miniaturizable, .resizable],
        backing: .buffered,
        defer: false
    )
    let webView = WKWebView(frame: .zero)
    let status = NSTextField(wrappingLabelWithString: "正在启动")
    var booting = false
    var asking = false
    var checking = false
    var stopping = false
    // 每次启动、停止都加一；巡检回来时号对不上，结果就过期了，不弹。
    var epoch = 0
    var snoozeUntil = Date.distantPast

    func applicationDidFinishLaunching(_ notification: Notification) {
        window.title = "AI4S 看板"
        window.delegate = self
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
        // 开着应用时定期查一遍：某个进程停了，到点的日报、榜单就不会跑，要提示重启。
        Timer.scheduledTimer(timeInterval: 300, target: self, selector: #selector(checkParts), userInfo: nil, repeats: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    // 停止脚本还在等后台采集收尾时退出应用，脚本的输出管道断了，写下一行就会被系统结束，接口和代理就漏停了。
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard stopping else { return .terminateNow }
        tell("正在停止采集", "后台采集在收尾，最长约 8 分钟。停完会自动退出。")
        return .terminateCancel
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        guard stopping else { return true }
        tell("正在停止采集", "后台采集在收尾，最长约 8 分钟。停完会自动退出。")
        return false
    }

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
        // 刚从状态页切回来（启动或重启成功），页面可能还是旧的错误页：重新加载。
        let wasShowing = window.contentView === webView
        window.contentView = webView
        if webView.url == nil || !wasShowing { webView.load(URLRequest(url: siteURL)) }
    }

    func boot() {
        guard !booting, !stopping else { return }
        booting = true
        epoch += 1
        Task.detached { [weak self] in
            guard let self else { return }
            if let problem = self.boardProblem() {
                await MainActor.run { self.showStatus(problem); self.booting = false }
                return
            }
            let siteWasUp = await self.siteIsUp()
            if siteWasUp { await MainActor.run { self.showBoard() } }
            // 网站在，不代表接口和后台采集也在：缺哪个，start.command 补哪个，已在运行的不动。
            var failure: String? = nil
            if !siteWasUp || self.missingParts() != [] {
                if !siteWasUp { await MainActor.run { self.showStatus("正在启动") } }
                let (code, output) = self.runScript("\(boardRoot)/start.command")
                let tail = output.split(separator: "\n").suffix(20).joined(separator: "\n")
                if code == 0 { failure = await self.verifyStarted(tail) }
                else {
                    let what = self.missingParts().map { $0.isEmpty ? "" : "\(self.names($0))没在运行。" } ?? "也检查不了进程。"
                    failure = "启动失败（退出码 \(code)）。\(what)\n\n\(tail.isEmpty ? "没有输出。" : tail)"
                }
            }
            let message = failure
            await MainActor.run {
                self.booting = false
                // 已经在显示看板就不再加载一次；中途切到了状态页（比如导航失败）才切回来。
                guard let message else { if self.window.contentView !== self.webView { self.showBoard() }; return }
                if siteWasUp { self.tell("重新启动没有成功", message) } else { self.showStatus(message) }
            }
        }
    }

    /// start.command 写完 pid 就返回，进程可能几秒后才退出（比如连不上数据库）。
    /// 等网站能打开、四个进程都在，再隔 5 秒看一次没退，才算启动成功。
    nonisolated func verifyStarted(_ tail: String) async -> String? {
        let deadline = ContinuousClock.now + .seconds(90)
        var ready = false
        while ContinuousClock.now < deadline {
            if await siteIsUp(), missingParts() == [] { ready = true; break }
            try? await Task.sleep(nanoseconds: 1_000_000_000)
        }
        if ready { try? await Task.sleep(nanoseconds: 5_000_000_000) }
        let missing = missingParts()
        let siteUp = await siteIsUp()
        if ready && missing == [] && siteUp { return nil }
        let what: String
        if let missing {
            if !missing.isEmpty { what = "\(names(missing))没有起来" }
            else if siteUp { what = "90 秒内没能确认启动完成（最后再看时四个进程和网站都在；应用开着时 5 分钟内会再查一次）" }
            else { what = "启动脚本已经结束，但 http://127.0.0.1:3000 没有响应" }
        } else {
            what = "检查不了进程是否在运行（scripts/local-control.sh 出错）"
        }
        return "\(what)。\n\n\(tail.isEmpty ? "没有输出。" : tail)"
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

    /// 没在运行的进程。判断规则和 start.command、stop.command 是同一份（scripts/local-control.sh 的 board_running），
    /// 这里只读，不补写 pid 文件。检查本身跑不起来（文件被删、出错）时返回 nil，不当成进程停了。
    nonisolated func missingParts() -> [String]? {
        // board_running 只用 0（在跑）和 1（没在跑）；别的退出码（函数没定义、脚本坏了）算检查出错。
        let check = "source scripts/local-control.sh || exit 2; type board_running >/dev/null 2>&1 || exit 2; for n in \(parts.map { $0.0 }.joined(separator: " ")); do s=0; board_running $n >/dev/null || s=$?; if [ $s = 1 ]; then echo $n; elif [ $s != 0 ]; then exit 3; fi; done"
        let (code, output) = run("/bin/bash", ["-c", check])
        guard code == 0 else { return nil }
        let missing = Set(output.split(separator: "\n").map(String.init))
        return parts.map { $0.0 }.filter { missing.contains($0) }
    }

    nonisolated func names(_ missing: [String]) -> String {
        parts.filter { missing.contains($0.0) }.map { $0.1 }.joined(separator: "、")
    }

    @objc func checkParts() {
        guard !checking, !booting, !stopping, !asking, Date() >= snoozeUntil else { return }
        checking = true
        let started = epoch
        Task.detached { [weak self] in
            guard let self else { return }
            let problem = self.boardProblem()
            let missing: [String]? = problem == nil ? self.missingParts() : []
            await MainActor.run {
                self.checking = false
                // 检查期间可能已经启动过、正在停止，或用户选了稍后提醒。
                guard started == self.epoch, !self.booting, !self.stopping, Date() >= self.snoozeUntil else { return }
                if let problem { self.ask("看板项目读不到了", problem, restart: false) }
                else if missing == nil {
                    self.ask("检查不了进程", "运行 \(boardRoot)/scripts/local-control.sh 检查进程时出错，没法确认后台采集还在不在。", restart: false)
                } else if missing == [], self.window.contentView !== self.webView {
                    // 四个都在、窗口却停在状态页（比如上次启动确认超时）：重新确认网站，切回看板。
                    self.boot()
                } else if let missing, !missing.isEmpty {
                    self.ask("\(self.names(missing))停了", "停着的时候，到点的日报、热点榜和资料刷新都不会执行。现在重新启动吗？已经在运行的部分不会动。", restart: true)
                }
            }
        }
    }

    /// 提示都挂在看板窗口上（sheet），不在桌面上另弹窗口。
    func ask(_ title: String, _ text: String, restart: Bool) {
        guard !asking, window.attachedSheet == nil else { return }
        asking = true
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = text
        if restart { alert.addButton(withTitle: "重新启动") }
        alert.addButton(withTitle: "一小时后再提醒")
        alert.beginSheetModal(for: window) { [weak self] answer in
            guard let self else { return }
            self.asking = false
            if restart && answer == .alertFirstButtonReturn { self.boot() } else { self.snoozeUntil = Date().addingTimeInterval(3600) }
        }
    }

    func tell(_ title: String, _ text: String) {
        guard window.attachedSheet == nil else { return }
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = text
        alert.beginSheetModal(for: window)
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
    nonisolated func runScript(_ path: String) -> (Int32, String) { run("/bin/bash", [path]) }

    nonisolated func run(_ executable: String, _ arguments: [String]) -> (Int32, String) {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: executable)
        process.arguments = arguments
        process.currentDirectoryURL = URL(fileURLWithPath: boardRoot)
        let pipe = Pipe()
        process.standardOutput = pipe
        process.standardError = pipe
        do { try process.run() } catch {
            return (1, "无法执行 \(([executable] + arguments).joined(separator: " "))：\(error.localizedDescription)")
        }
        // 先读完再等退出：输出塞满管道时，先等会互相卡住。
        let data = pipe.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        return (process.terminationStatus, String(data: data, encoding: .utf8) ?? "")
    }

    @objc func openSettings(_ sender: Any?) { if webView.url != nil { webView.load(URLRequest(url: siteURL.appendingPathComponent("settings"))) } }
    @objc func goBack(_ sender: Any?) { webView.goBack() }
    @objc func goForward(_ sender: Any?) { webView.goForward() }
    @objc func reloadPage(_ sender: Any?) { if window.contentView !== webView { boot() } else { webView.reload() } }

    @objc func stopAndQuit(_ sender: Any?) {
        // 启动脚本还在写 pid 时停，停止脚本可能先扫完，启动脚本随后又把服务拉起来。两个脚本之间另有仓库级互斥。
        if booting { tell("正在启动", "等启动完成后再停止采集。"); return }
        guard !stopping else { return }
        stopping = true
        epoch += 1
        showStatus("正在停止采集。后台采集会先把手上的任务收尾，最长约 8 分钟。")
        Task.detached { [weak self] in
            guard let self else { return }
            if let problem = self.boardProblem() {
                await MainActor.run { self.stopping = false; self.showStatus(problem) }
                return
            }
            let (code, output) = self.runScript("\(boardRoot)/stop.command")
            await MainActor.run {
                if code == 0 { self.stopping = false; NSApp.terminate(nil); return }
                self.stopping = false
                let tail = output.split(separator: "\n").suffix(12).joined(separator: "\n")
                self.showStatus("停止采集失败（退出码 \(code)），采集可能还在运行。可以再点一次「停止采集并退出」。\n\n\(tail)")
            }
        }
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
