import Foundation

/// Which drinks the wheel has and which one is in the middle.
///
/// It goes round and round, so the place on it is any whole number, and two
/// places a full round apart are the same drink. That way a turn from the last
/// drink to the first is one step for the screen as well, not a run back.
struct DrinkWheel: Equatable, Sendable {
    private(set) var keys: [DrinkKey]
    private(set) var position = 0

    init(keys: [DrinkKey] = DrinkCatalog.defaultOrder) {
        self.keys = keys.isEmpty ? DrinkCatalog.defaultOrder : keys
    }

    var selected: DrinkKey { key(at: position) }

    func key(at place: Int) -> DrinkKey {
        let index = place % keys.count
        return keys[index < 0 ? index + keys.count : index]
    }

    mutating func turn(to place: Int) {
        position = place
    }

    /// Turn to a drink the shorter way round. Nothing happens for one that
    /// isn't on the wheel.
    mutating func select(_ key: DrinkKey) {
        guard let index = keys.firstIndex(of: key) else {
            return
        }
        let count = keys.count
        var step = (index - position) % count
        if step > count / 2 {
            step -= count
        } else if step < -(count / 2) {
            step += count
        }
        position += step
    }

    /// Take another order and keep the drink in the middle, if it is still on.
    mutating func replaceKeys(_ newKeys: [DrinkKey]) {
        guard !newKeys.isEmpty, newKeys != keys else {
            return
        }
        let current = selected
        keys = newKeys
        select(current)
    }
}
