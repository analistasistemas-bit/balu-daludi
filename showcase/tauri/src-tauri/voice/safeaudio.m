#import "safeaudio.h"

/// The exception as an NSError: its name and reason, for the log.
static NSError *thrown(NSException *e) {
    NSString *why = [NSString stringWithFormat:@"%@: %@", e.name, e.reason ?: @"no reason given"];
    return [NSError errorWithDomain:@"SafeAudio" code:1 userInfo:@{NSLocalizedDescriptionKey: why}];
}

static NSError *failed(NSString *why, NSInteger code) {
    return [NSError errorWithDomain:@"SafeAudio" code:code userInfo:@{NSLocalizedDescriptionKey: why}];
}

@implementation SafeAudio

+ (AVAudioInputNode *)inputOf:(AVAudioEngine *)engine error:(NSError **)error {
    @try {
        AVAudioInputNode *input = engine.inputNode;
        if (!input && error) *error = failed(@"no input node", 2);
        return input;
    } @catch (NSException *e) { if (error) *error = thrown(e); return nil; }
}

+ (AVAudioFormat *)formatOf:(AVAudioInputNode *)input error:(NSError **)error {
    @try {
        AVAudioFormat *format = [input outputFormatForBus:0];
        if (format.sampleRate > 0 && format.channelCount > 0) return format;
        if (error) *error = failed(@"the mic reports no format", 3);
        return nil;
    } @catch (NSException *e) { if (error) *error = thrown(e); return nil; }
}

+ (BOOL)useDevice:(AudioDeviceID)device on:(AVAudioInputNode *)input error:(NSError **)error {
    @try {
        AudioUnit unit = input.audioUnit;
        OSStatus status = unit ? AudioUnitSetProperty(unit, kAudioOutputUnitProperty_CurrentDevice, kAudioUnitScope_Global, 0, &device, sizeof(device)) : kAudioUnitErr_Uninitialized;
        if (status == noErr) return YES;
        if (error) *error = failed(@"the mic can't be selected", status);
        return NO;
    } @catch (NSException *e) { if (error) *error = thrown(e); return NO; }
}

+ (BOOL)voiceProcessingOn:(AVAudioInputNode *)input error:(NSError **)error {
    @try { return [input setVoiceProcessingEnabled:YES error:error]; }
    @catch (NSException *e) { if (error) *error = thrown(e); return NO; }
}

/// For a call only Swift spells well (the ducking setting). Keep Swift objects that need releasing out of the block: an
/// exception skips its clean-up.
+ (BOOL)run:(void (NS_NOESCAPE ^)(void))block error:(NSError **)error {
    @try { block(); return YES; }
    @catch (NSException *e) { if (error) *error = thrown(e); return NO; }
}

+ (BOOL)tap:(AVAudioInputNode *)input format:(AVAudioFormat *)format block:(AVAudioNodeTapBlock)block error:(NSError **)error {
    @try { [input installTapOnBus:0 bufferSize:1024 format:format block:block]; return YES; }
    @catch (NSException *e) { if (error) *error = thrown(e); return NO; }
}

+ (BOOL)start:(AVAudioEngine *)engine error:(NSError **)error {
    @try { [engine prepare]; return [engine startAndReturnError:error]; }
    @catch (NSException *e) { if (error) *error = thrown(e); return NO; }
}

/// Tap off, engine stopped, each on its own so the second runs even when the first throws.
+ (BOOL)close:(AVAudioEngine *)engine error:(NSError **)error {
    BOOL ok = YES;
    @try { [engine.inputNode removeTapOnBus:0]; } @catch (NSException *e) { ok = NO; if (error) *error = thrown(e); }
    @try { [engine stop]; } @catch (NSException *e) { ok = NO; if (error) *error = thrown(e); }
    return ok;
}

@end
