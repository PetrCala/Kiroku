//
//  WatchBridge.m
//  Kiroku
//
//  Legacy-bridge export of the Swift WatchBridge module (see WatchBridge.swift).
//  Works under the New Architecture via the interop layer, same as
//  RCTBootSplash; no TurboModule codegen needed. Declared against
//  RCTEventEmitter because the watch reports back, as the `watchStateChanged`
//  event.
//

#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>

@interface RCT_EXTERN_MODULE(WatchBridge, RCTEventEmitter)

RCT_EXTERN_METHOD(updateCredential:(NSDictionary *)credential)
RCT_EXTERN_METHOD(clearCredential)
RCT_EXTERN_METHOD(markSignOut:(NSString *)uid
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(cancelSignOut)
RCT_EXTERN_METHOD(getWatchState:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

@end
