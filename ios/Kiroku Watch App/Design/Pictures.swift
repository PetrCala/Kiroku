import SwiftUI

/// The pictures in the asset catalog, all of one colour and drawn in the
/// colour of the text around them. The drinks are the phone's own
/// (`assets/images/`).
enum Picture: String, CaseIterable {
    case beer = "drink-beer"
    case wine = "drink-wine"
    case cocktail = "drink-cocktail"
    case strongShot = "drink-strong-shot"
    case weakShot = "drink-weak-shot"
    case other = "drink-other"
    case plus = "glyph-plus"
    case cloud = "glyph-cloud"
    case phone = "glyph-phone"
    case people = "glyph-people"

    init(_ drink: DrinkKey) {
        switch drink {
        case .smallBeer, .beer: self = .beer
        case .wine: self = .wine
        case .cocktail: self = .cocktail
        case .strongShot: self = .strongShot
        case .weakShot: self = .weakShot
        case .other: self = .other
        }
    }
}

struct PictureView: View {
    let picture: Picture
    let size: CGFloat

    var body: some View {
        Image(picture.rawValue)
            .renderingMode(.template)
            .resizable()
            .scaledToFit()
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

/// A drink's picture. A small beer is the same glass drawn smaller in the same
/// box, so names stay in line.
struct DrinkPicture: View {
    let drink: DrinkKey
    let size: CGFloat

    var body: some View {
        PictureView(picture: Picture(drink), size: drink == .smallBeer ? size * 0.8 : size)
            .frame(width: size, height: size)
    }
}
