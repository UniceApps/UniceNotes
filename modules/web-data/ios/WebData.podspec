Pod::Spec.new do |s|
  s.name           = 'WebData'
  s.version        = '1.0.0'
  s.summary        = 'Donnees des WebViews'
  s.description    = 'Efface cookies et stockage des WebViews a la deconnexion'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = {
    :ios => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
