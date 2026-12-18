package expo.modules.webdata

import android.webkit.CookieManager
import android.webkit.WebStorage
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class WebDataModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WebData")

    // cookies (partagés avec les requêtes de l'app) et stockage de toutes les webviews
    AsyncFunction("clear") { promise: Promise ->
      WebStorage.getInstance().deleteAllData()
      val cookies = CookieManager.getInstance()
      cookies.removeAllCookies {
        cookies.flush()
        promise.resolve(null)
      }
    }.runOnQueue(Queues.MAIN)
  }
}
