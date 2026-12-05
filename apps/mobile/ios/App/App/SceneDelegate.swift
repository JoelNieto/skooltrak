import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = AppViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

/// MOB-001-S07: the app's screen, with the plugin that turns iOS's swipe back on and off.
/// Kept in this file so the Xcode project doesn't need a new file reference.
class AppViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(SwipeBackPlugin())
    }
}

/// FR-MOB-001.16: WebKit's own back swipe (the previous screen follows the finger), over the
/// app's history. The web app turns it on for deeper screens only (BR-MOB-001.11, `core/swipe-back.ts`).
/// Off until the web app asks.
///
/// `allowsBackForwardNavigationGestures` stays on for good: WebKit only records the snapshots the
/// swipe shows while it is on, and without one the swipe shows a white page, also in dark mode.
/// So the swipe is switched off and on through WebKit's edge-pan recognizers instead.
@objc(SwipeBackPlugin)
public class SwipeBackPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SwipeBackPlugin"
    public let jsName = "SwipeBack"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setEnabled", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        DispatchQueue.main.async {
            self.webView?.allowsBackForwardNavigationGestures = true
            self.setSwipe(enabled: false)
        }
    }

    @objc func setEnabled(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? false
        DispatchQueue.main.async {
            self.setSwipe(enabled: enabled)
            call.resolve()
        }
    }

    /// Turns WebKit's swipe recognizers (screen-edge pans) on or off. If WebKit keeps them
    /// somewhere else, falls back to the property, which also stops the snapshots.
    private func setSwipe(enabled: Bool) {
        guard let webView = webView else { return }
        let swipes = (webView.gestureRecognizers ?? []).filter { $0 is UIScreenEdgePanGestureRecognizer }
        if swipes.isEmpty {
            webView.allowsBackForwardNavigationGestures = enabled
        } else {
            swipes.forEach { $0.isEnabled = enabled }
        }
    }
}
