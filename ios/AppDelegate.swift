//
//  AppDelegate.swift
//  kiroku
//

import Expo
import ExpoModulesCore
import FirebaseCore
import React
import ReactAppDependencyProvider
import React_RCTAppDelegate
import UIKit
import UserNotifications

// Matches the BootSplash.storyboard background.
private let bootSplashYellow = UIColor(red: 0.9607843, green: 0.76862745, blue: 0, alpha: 1)

// The app uses the UIScene life cycle: apps built with the iOS 27 SDK that don't
// adopt it hit a UIKit assert at launch on iOS 27 (TN3187). AppDelegate does the
// process-wide setup; SceneDelegate owns the window, incoming links and the
// foreground hooks, which UIKit no longer sends to the app delegate.
@main
class AppDelegate: ExpoAppDelegate {
  // Set by SceneDelegate once the scene connects. Some libraries still look up
  // the app delegate's window.
  var window: UIWindow?
  var reactNativeDelegate: ExpoReactNativeFactoryDelegate?
  var reactNativeFactory: ExpoReactNativeFactory?

  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    // Initialize the native Firebase iOS SDK before any JS code runs.
    // @react-native-firebase modules (crashlytics, perf, app) call into the
    // native default app at JS module-load time; without this configure call
    // they throw "No Firebase App '[DEFAULT]' has been created", which aborts
    // module evaluation before AppRegistry.registerComponent and leaves the
    // app stuck on a white screen.
    FirebaseApp.configure()

    // Before any JS runs, so the first StatusBar call from JS is not lost.
    StatusBarAppearance.takeOverReactNativeStatusBarCalls()

    let delegate = ReactNativeDelegate()
    let factory = ExpoReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()

    reactNativeDelegate = delegate
    reactNativeFactory = factory
    bindReactNativeFactory(factory)

    // Force the app to LTR mode.
    RCTI18nUtil.sharedInstance().allowRTL(false)
    RCTI18nUtil.sharedInstance().forceRTL(false)

    _ = super.application(application, didFinishLaunchingWithOptions: launchOptions)

    if !UserDefaults.standard.bool(forKey: "isFirstRunComplete") {
      UIApplication.shared.applicationIconBadgeNumber = 0
      UserDefaults.standard.set(true, forKey: "isFirstRunComplete")
    }

    return true
  }

  // This methods is needed to support the hardware keyboard shortcuts
  func keyCommands() -> [Any]? {
    return HardwareShortcuts.sharedInstance().keyCommands()
  }

  func handleKeyCommand(_ keyCommand: UIKeyCommand) {
    HardwareShortcuts.sharedInstance().handleKeyCommand(keyCommand)
  }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene,
      let appDelegate = UIApplication.shared.delegate as? AppDelegate
    else {
      return
    }

    let window = UIWindow(windowScene: windowScene)
    // Match BootSplash.storyboard background so there is never a white frame
    // peeking through during the OS LaunchScreen → RCTBootSplash overlay handoff.
    window.backgroundColor = bootSplashYellow
    self.window = window

    // iOS may discard a background scene and connect a new one later while the
    // process, and React Native with it, keeps running. Move the running React
    // root into the new window rather than start a second copy of the app.
    if let previousWindow = appDelegate.window,
      let rootViewController = previousWindow.rootViewController
    {
      previousWindow.rootViewController = nil
      window.rootViewController = rootViewController
      window.makeKeyAndVisible()
      appDelegate.window = window
      // JS is already listening, so a link that brought the scene back goes
      // through the usual URL events.
      self.scene(scene, openURLContexts: connectionOptions.urlContexts)
      connectionOptions.userActivities.forEach { self.scene(scene, continue: $0) }
      return
    }

    appDelegate.window = window
    appDelegate.reactNativeFactory?.startReactNative(
      withModuleName: "kiroku",
      in: window,
      launchOptions: Self.launchOptions(from: connectionOptions)
    )

    // Override the React root view controller's view backgroundColor so it
    // matches the storyboard yellow. ExpoReactNativeFactory installs an
    // RCTSurfaceHostingProxyRootView whose default background is the system
    // background (white on light mode). Painting it yellow means any frame
    // where the cross-dissolve transition reveals it will not flash white.
    window.rootViewController?.view.backgroundColor = bootSplashYellow

    // Add the BootSplash storyboard view as a subview of the proxy root view.
    // JS calls BootSplash.hide() with fade=1. The native cross-dissolve forces
    // iOS to render the React tree underneath BEFORE the storyboard alpha hits
    // 0, masking Fabric's incremental mounting cascade.
    if let rootView = window.rootViewController?.view {
      RCTBootSplash.initWithStoryboard("BootSplash", rootView: rootView)
    }
  }

  // Clear delivered notifications and the icon badge whenever the app comes to
  // the foreground: once the user is in the app, the tray entries are stale
  // (the Friends tab badge carries the pending-request count instead). A tap
  // on a notification is delivered to JS before this, so it isn't lost.
  func sceneDidBecomeActive(_ scene: UIScene) {
    let center = UNUserNotificationCenter.current()
    center.removeAllDeliveredNotifications()
    if #available(iOS 16.0, *) {
      center.setBadgeCount(0) { _ in }
    } else {
      UIApplication.shared.applicationIconBadgeNumber = 0
    }
  }

  // A custom-scheme link (kiroku://) while the app is running.
  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    for context in URLContexts {
      RCTLinkingManager.application(UIApplication.shared, open: context.url, options: [:])
    }
  }

  // A universal link (applinks:app.kiroku.cz) while the app is running.
  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    RCTLinkingManager.application(
      UIApplication.shared,
      continue: userActivity,
      restorationHandler: { _ in }
    )
  }

  // Linking.getInitialURL reads the link that opened the app from the launch
  // options React Native was started with. With scenes, UIKit hands that link to
  // the scene's connection options instead and leaves the launch options empty,
  // so rebuild the two entries RCTLinkingManager looks for.
  private static func launchOptions(
    from connectionOptions: UIScene.ConnectionOptions
  ) -> [UIApplication.LaunchOptionsKey: Any] {
    var launchOptions: [UIApplication.LaunchOptionsKey: Any] = [:]
    if let url = connectionOptions.urlContexts.first?.url {
      launchOptions[.url] = url
    }
    if let activity = connectionOptions.userActivities.first(where: {
      $0.activityType == NSUserActivityTypeBrowsingWeb
    }) {
      launchOptions[.userActivityDictionary] = [
        UIApplication.LaunchOptionsKey.userActivityType.rawValue: activity.activityType,
        "UIApplicationLaunchOptionsUserActivityKey": activity,
      ]
    }
    return launchOptions
  }
}

class ReactNativeDelegate: ExpoReactNativeFactoryDelegate {
  override func createRootViewController() -> UIViewController {
    return RootViewController()
  }

  override func sourceURL(for bridge: RCTBridge) -> URL? {
    return self.bundleURL()
  }

  override func bundleURL() -> URL? {
    #if DEBUG
      return RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
    #else
      return Bundle.main.url(forResource: "main", withExtension: "jsbundle")
    #endif
  }
}

// The view controller React Native renders into. UIKit asks it what the status
// bar should look like, because UIViewControllerBasedStatusBarAppearance is YES.
final class RootViewController: UIViewController {
  override var preferredStatusBarStyle: UIStatusBarStyle {
    return StatusBarAppearance.style
  }

  override var prefersStatusBarHidden: Bool {
    return StatusBarAppearance.isHidden
  }

  override var preferredStatusBarUpdateAnimation: UIStatusBarAnimation {
    return StatusBarAppearance.updateAnimation
  }

  // react-native-screens makes every view controller pass these questions on to
  // its last screen container child, whose answer ignores the StatusBar module.
  // Kiroku sets the status bar from JS only, so answer them here.
  override var childForStatusBarStyle: UIViewController? {
    return nil
  }

  override var childForStatusBarHidden: UIViewController? {
    return nil
  }
}

// Apps built with the iOS 27 SDK can't change the status bar through
// UIApplication any more: UIKit ignores setStatusBarHidden and
// setStatusBarStyle (see UIApplication.h in that SDK). React Native 0.81's
// StatusBar module calls exactly those, so the bar stayed hidden after launch
// (Info.plist hides it for the launch screen) and its style never followed the
// app theme. This moves StatusBar to view-controller-based appearance, the way
// React Native 0.88.1 does it (react/react-native#59542): the module's two
// setters store what JS asks for, and RootViewController hands that to UIKit.
//
// Remove after upgrading to React Native 0.88.1 or later, and have
// RootViewController return the RCTStatusBarAppearance values instead.
enum StatusBarAppearance {
  // Hidden as on the launch screen until JS mounts its StatusBar.
  private(set) static var isHidden =
    Bundle.main.object(forInfoDictionaryKey: "UIStatusBarHidden") as? Bool ?? false
  private(set) static var style = UIStatusBarStyle.default
  private(set) static var updateAnimation = UIStatusBarAnimation.none

  static func takeOverReactNativeStatusBarCalls() {
    guard let manager = NSClassFromString("RCTStatusBarManager") else {
      NSLog("[StatusBar] RCTStatusBarManager not found, so StatusBar calls from JS do nothing")
      return
    }

    // - (void)setStyle:(NSString *)style animated:(BOOL)animated
    let setStyle: @convention(block) (AnyObject, NSString?, Bool) -> Void = { _, style, animated in
      DispatchQueue.main.async {
        StatusBarAppearance.style = StatusBarAppearance.statusBarStyle(from: style as String?)
        StatusBarAppearance.requestUpdate(animated: animated)
      }
    }
    replaceMethod(
      of: manager,
      named: "setStyle:animated:",
      encodings: ["v@:@B", "v@:@c"],
      with: unsafeBitCast(setStyle, to: AnyObject.self)
    )

    // - (void)setHidden:(BOOL)hidden withAnimation:(NSString *)withAnimation
    let setHidden: @convention(block) (AnyObject, Bool, NSString?) -> Void = {
      _, hidden, withAnimation in
      DispatchQueue.main.async {
        let animation = StatusBarAppearance.statusBarAnimation(from: withAnimation as String?)
        StatusBarAppearance.isHidden = hidden
        StatusBarAppearance.updateAnimation = animation
        StatusBarAppearance.requestUpdate(animated: animation != .none)
      }
    }
    replaceMethod(
      of: manager,
      named: "setHidden:withAnimation:",
      encodings: ["v@:B@", "v@:c@"],
      with: unsafeBitCast(setHidden, to: AnyObject.self)
    )
  }

  // Swaps in the new implementation only if the method still has the shape the
  // block expects (digits stripped from the type encoding; BOOL is "c" on x86_64).
  private static func replaceMethod(
    of cls: AnyClass,
    named name: String,
    encodings: Set<String>,
    with block: AnyObject
  ) {
    guard let method = class_getInstanceMethod(cls, NSSelectorFromString(name)),
      let typeEncoding = method_getTypeEncoding(method),
      encodings.contains(String(cString: typeEncoding).filter({ !$0.isNumber }))
    else {
      NSLog("[StatusBar] RCTStatusBarManager %@ changed shape, so it was left alone", name)
      return
    }
    method_setImplementation(method, imp_implementationWithBlock(block))
  }

  private static func requestUpdate(animated: Bool) {
    guard var controller = (UIApplication.shared.delegate as? AppDelegate)?.window?.rootViewController
    else {
      return
    }
    // A presented full-screen controller, such as a React Native Modal, decides
    // the status bar while it is up. UIKit asks RootViewController again once it
    // is dismissed.
    while let presented = controller.presentedViewController, !presented.isBeingDismissed {
      controller = presented
    }
    if animated {
      UIView.animate(withDuration: UINavigationController.hideShowBarDuration) {
        controller.setNeedsStatusBarAppearanceUpdate()
      }
    } else {
      controller.setNeedsStatusBarAppearanceUpdate()
    }
  }

  // Same mapping as RCTStatusBarManager.
  private static func statusBarStyle(from value: String?) -> UIStatusBarStyle {
    switch value {
    case "light-content": return .lightContent
    case "dark-content": return .darkContent
    default: return .default
    }
  }

  private static func statusBarAnimation(from value: String?) -> UIStatusBarAnimation {
    switch value {
    case "fade": return .fade
    case "slide": return .slide
    default: return .none
    }
  }
}
