import ExpoModulesCore
import WebKit

public class WebDataModule: Module {
  public func definition() -> ModuleDefinition {
    Name("WebData")

    // cookies, stockage et cache de toutes les webviews, et cookies des requêtes de l'app
    AsyncFunction("clear") { (promise: Promise) in
      HTTPCookieStorage.shared.removeCookies(since: .distantPast)
      WKWebsiteDataStore.default().removeData(
        ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(),
        modifiedSince: .distantPast
      ) {
        promise.resolve(nil)
      }
    }.runOnQueue(.main)
  }
}
