# Adds a UI test target to the Flutter-generated Runner project at CI time.
#
# Why not commit the target instead: Runner.xcodeproj belongs to the app's own
# build, and the mobile side changes it. A committed project file would collide
# with every bundle that touches iOS. Generating it from this script on the
# runner keeps the test target out of everyone's way and still runs the same
# walk every time.
#
# Usage: ruby add_uitest_target.rb <path to Runner.xcodeproj>
require 'xcodeproj'

proj_path = ARGV[0] || 'apps/mobile/ios/Runner.xcodeproj'
tests_dir = File.join(File.dirname(proj_path), 'RunnerUITests')
proj = Xcodeproj::Project.open(proj_path)

app = proj.targets.find { |t| t.name == 'Runner' }
raise "no Runner target in #{proj_path}" if app.nil?

if proj.targets.any? { |t| t.name == 'RunnerUITests' }
  puts 'RunnerUITests already present'
  exit 0
end

target = proj.new_target(:ui_test_bundle, 'RunnerUITests', :ios, '15.0')
group = proj.main_group.find_subpath('RunnerUITests', true)
group.set_source_tree('SOURCE_ROOT')
group.set_path('RunnerUITests')

Dir.glob(File.join(tests_dir, '*.swift')).sort.each do |file|
  ref = group.new_reference(File.basename(file))
  target.add_file_references([ref])
end

target.build_configurations.each do |config|
  settings = config.build_settings
  settings['PRODUCT_BUNDLE_IDENTIFIER'] = 'com.stylek.app.uitests'
  settings['PRODUCT_NAME'] = '$(TARGET_NAME)'
  settings['TEST_TARGET_NAME'] = 'Runner'
  settings['SWIFT_VERSION'] = '5.0'
  settings['IPHONEOS_DEPLOYMENT_TARGET'] = '15.0'
  settings['TARGETED_DEVICE_FAMILY'] = '1'
  settings['GENERATE_INFOPLIST_FILE'] = 'YES'
  # A simulator build is never signed, and asking for signing here only makes
  # the runner look for a certificate it does not have.
  settings['CODE_SIGNING_ALLOWED'] = 'NO'
  settings['CODE_SIGNING_REQUIRED'] = 'NO'
  settings['CODE_SIGN_IDENTITY'] = ''
  settings['ALWAYS_EMBED_SWIFT_STANDARD_LIBRARIES'] = 'YES'
end

target.add_dependency(app)

# Run the tests through the app's own scheme. A scheme of its own made Xcode
# build the app a second way, and the plugin packages could not find the Flutter
# module that way; the Runner scheme is the one Flutter itself builds with, so
# the test rides along on a build that is known to work.
runner_scheme = Xcodeproj::XCScheme.shared_data_dir(proj_path) + 'Runner.xcscheme'
if File.exist?(runner_scheme)
  scheme = Xcodeproj::XCScheme.new(runner_scheme)
  unless scheme.test_action.testables.any? { |t| t.buildable_references.any? { |r| r.target_name == 'RunnerUITests' } }
    scheme.add_test_target(target)
  end
  scheme.save_as(proj_path, 'Runner', true)
  puts 'added RunnerUITests to the Runner scheme'
else
  scheme = Xcodeproj::XCScheme.new
  scheme.add_build_target(target)
  scheme.add_test_target(target)
  scheme.save_as(proj_path, 'RunnerUITests', true)
  puts 'Runner scheme not found; wrote a RunnerUITests scheme instead'
end

proj.save
puts "added RunnerUITests with #{Dir.glob(File.join(tests_dir, '*.swift')).size} source file(s)"
