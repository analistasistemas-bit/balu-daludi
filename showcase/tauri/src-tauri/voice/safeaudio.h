// The voice helper's Objective-C part: AVAudioEngine throws Objective-C exceptions (not Swift errors) for a mic it can't
// work with, most often while a headset is connecting, and Swift can't catch one: the helper died (SIGABRT) in the
// middle of a call. Each method here makes one such call under @try, so the exception never crosses a Swift frame, and
// hands it to Swift as an ordinary error. build.rs compiles it into jarvis-voice, with this file as the bridging header.
#import <AVFoundation/AVFoundation.h>
#import <AudioToolbox/AudioToolbox.h>
#import <CoreAudio/CoreAudio.h>

NS_ASSUME_NONNULL_BEGIN

@interface SafeAudio : NSObject
+ (nullable AVAudioInputNode *)inputOf:(AVAudioEngine *)engine error:(NSError **)error NS_SWIFT_NAME(input(of:));
+ (nullable AVAudioFormat *)formatOf:(AVAudioInputNode *)input error:(NSError **)error NS_SWIFT_NAME(format(of:));
+ (BOOL)useDevice:(AudioDeviceID)device on:(AVAudioInputNode *)input error:(NSError **)error NS_SWIFT_NAME(use(_:on:));
+ (BOOL)voiceProcessingOn:(AVAudioInputNode *)input error:(NSError **)error NS_SWIFT_NAME(voiceProcessing(on:));
+ (BOOL)run:(void (NS_NOESCAPE ^)(void))block error:(NSError **)error NS_SWIFT_NAME(run(_:));
+ (BOOL)tap:(AVAudioInputNode *)input format:(AVAudioFormat *)format block:(AVAudioNodeTapBlock)block error:(NSError **)error NS_SWIFT_NAME(tap(_:format:block:));
+ (BOOL)start:(AVAudioEngine *)engine error:(NSError **)error NS_SWIFT_NAME(start(_:));
+ (BOOL)close:(AVAudioEngine *)engine error:(NSError **)error NS_SWIFT_NAME(close(_:));
@end

NS_ASSUME_NONNULL_END
