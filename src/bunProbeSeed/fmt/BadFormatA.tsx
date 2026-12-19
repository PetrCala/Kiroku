import React from "react"
import {View,Text} from "react-native"

export function BadFormatA({title,onPress}:{title:string,onPress:()=>void}){
    return <View style={{flex:1,alignItems:"center"}} accessibilityLabel="a long accessibility label for the view" testID="bad-format-a">
        <Text onPress={()=>onPress()}>{title}</Text>
        <View></View>
        {title?<Text>{title}</Text>:null}
    </View>
}
