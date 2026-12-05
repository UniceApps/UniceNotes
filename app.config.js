const fs = require('fs');
const path = require('path');

const { withAndroidManifest, withAppDelegate, withDangerousMod } = require('expo/config-plugins');

// KSCrash (Measure) re-protects __DATA_CONST on dlopen: crashes the simulator in map_images_nolock
const SWAP_RESET = [
  '#if targetEnvironment(simulator)',
  '    // undo KSCrash __cxa_throw swap (no toggle in Measure)',
  '    if let reset = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "ksct_swapReset") {',
  '      unsafeBitCast(reset, to: (@convention(c) () -> Void).self)()',
  '    }',
  '#endif',
].join('\n');

const withMeasureSimulatorFix = (config) =>
  withAppDelegate(config, (mod) => {
    if (!mod.modResults.contents.includes('ksct_swapReset')) {
      mod.modResults.contents = mod.modResults.contents.replace(
        /^\/\/ @generated end measure-init$/m,
        `$&\n${SWAP_RESET}`,
      );
    }
    return mod;
  });

// SDK 58 moved bindReactNativeFactory to SceneDelegate: give Measure its anchor back, before super.application
const MEASURE_ANCHOR = '    // measure anchor (was bindReactNativeFactory( before the SDK 58 scene life cycle)';

const withMeasureSceneAnchor = (config) =>
  withAppDelegate(config, (mod) => {
    const { contents } = mod.modResults;
    if (!/bindReactNativeFactory\(|window\s*=\s*UIWindow\(/.test(contents)) {
      mod.modResults.contents = contents.replace(
        /^\s*return super\.application\(application, didFinishLaunchingWithOptions: launchOptions\)$/m,
        `${MEASURE_ANCHOR}\n$&`,
      );
    }
    return mod;
  });

// sco.polytech.unice.fr (PronoteCampus) does not send the cross-signed HARICA root: Android 13 and older reject it
const HARICA_ROOT = 'src/assets/certs/harica-tls-rsa-root-ca-2021.pem';

const networkSecurityConfig = (cleartext) => `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config${cleartext ? ' cleartextTrafficPermitted="true"' : ''}>
    <trust-anchors>
      <certificates src="system" />
      <certificates src="@raw/harica_tls_rsa_root_ca_2021" />
    </trust-anchors>
  </base-config>
</network-security-config>
`;

const withHaricaRoot = (config) => {
  const withManifest = withAndroidManifest(config, (mod) => {
    const application = mod.modResults.manifest.application?.[0];
    if (application) application.$['android:networkSecurityConfig'] = '@xml/network_security_config';
    return mod;
  });
  return withDangerousMod(withManifest, [
    'android',
    (mod) => {
      const src = path.join(mod.modRequest.platformProjectRoot, 'app', 'src');
      const write = (file, contents) => {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, contents);
      };
      write(
        path.join(src, 'main', 'res', 'raw', 'harica_tls_rsa_root_ca_2021.pem'),
        fs.readFileSync(path.join(mod.modRequest.projectRoot, HARICA_ROOT)),
      );
      write(path.join(src, 'main', 'res', 'xml', 'network_security_config.xml'), networkSecurityConfig(false));
      // debug builds load the bundle from Metro over http, and usesCleartextTraffic is ignored once a config exists
      for (const variant of ['debug', 'debugOptimized']) {
        write(path.join(src, variant, 'res', 'xml', 'network_security_config.xml'), networkSecurityConfig(true));
      }
      return mod;
    },
  ]);
};

module.exports = ({ config }) => {
  const measurePlugin = [
    '@measuresh/react-native',
    {
      androidApiKey: process.env.MEASURE_ANDROID_API_KEY,
      androidApiUrl: 'https://ingest.measure.sh',
      iosApiKey: process.env.MEASURE_IOS_API_KEY,
      iosApiUrl: 'https://ingest.measure.sh',
    },
  ];

  return {
    ...config,
    // mods run in reverse order: a fix listed before a plugin runs after it, one listed after runs before it
    plugins: [
      ...(config.plugins ?? []),
      withMeasureSimulatorFix,
      measurePlugin,
      withMeasureSceneAnchor,
      withHaricaRoot,
    ],
    extra: {
      eas: {
        projectId: 'ec0ebd57-7227-4cd2-a71e-344e0a5fffe5',
      },
      github_hash: process.env.EAS_BUILD_GIT_COMMIT_HASH,
    },
  };
};
