import ExpoModulesCore
import UIKit
import WebKit

public class ContentScrollModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ContentScroll")

    View(ContentScrollMarkerView.self) {}

    View(WebViewInsetView.self) {
      Prop("obscuredBottom") { (view: WebViewInsetView, bottom: Double) in
        view.obscuredBottom = bottom
      }
    }
  }
}

// repère qui signale la ScrollView au contrôleur d'onglet, pour réduire la barre au défilement (iOS 26)
final class ContentScrollMarkerView: ExpoView {
  private weak var registeredScrollView: UIScrollView?
  private weak var registeredController: UIViewController?

  // l'onglet n'entre dans la fenêtre qu'à sa première ouverture : contrôleur et liste sont alors en place
  override func didMoveToWindow() {
    super.didMoveToWindow()
    guard window != nil,
          let scrollView = enclosingScrollView(),
          let controller = owningController(of: scrollView)
    else {
      return
    }
    if scrollView === registeredScrollView && controller === registeredController {
      return
    }
    // la barre d'onglets suit le bord bas
    controller.setContentScrollView(scrollView, for: .bottom)
    registeredScrollView = scrollView
    registeredController = controller
  }

  private func enclosingScrollView() -> UIScrollView? {
    var view = superview
    while let current = view {
      if let scrollView = current as? UIScrollView {
        return scrollView
      }
      view = current.superview
    }
    return nil
  }

  // le contrôleur le plus proche : celui de l'onglet
  private func owningController(of view: UIView) -> UIViewController? {
    var responder: UIResponder? = view
    while let current = responder {
      if let controller = current as? UIViewController {
        return controller
      }
      responder = current.next
    }
    return nil
  }
}

// repère à côté d'une WebView : ses éléments fixes restent au-dessus de la barre d'onglets (iOS 26)
final class WebViewInsetView: ExpoView {
  var obscuredBottom: Double = 0 {
    didSet { apply() }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    // la WKWebView est créée quand sa vue entre dans la fenêtre
    DispatchQueue.main.async { [weak self] in self?.apply() }
  }

  private func apply() {
    guard #available(iOS 26.0, *), window != nil, let parent = superview, let webView = findWebView(in: parent) else {
      return
    }
    // transparente par défaut dans react-native-webview : opaque, WebKit prolonge le fond de la page sous la barre
    webView.isOpaque = true
    webView.scrollView.backgroundColor = nil
    webView.obscuredContentInsets = UIEdgeInsets(top: 0, left: 0, bottom: max(0, obscuredBottom), right: 0)
  }

  private func findWebView(in view: UIView) -> WKWebView? {
    if let webView = view as? WKWebView {
      return webView
    }
    for child in view.subviews {
      if let webView = findWebView(in: child) {
        return webView
      }
    }
    return nil
  }
}
