import SwiftUI

/// The drink wheel, whose middle is the button that logs (docs/apple-watch.md
/// §2). The crown and a vertical drag turn it, a tap in the middle logs.
struct WheelView: View {
    let model: WatchModel
    /// Whether this is what the user is looking at. Only then may it have the
    /// crown and the double tap: the other page is alive all the time.
    let isFront: Bool

    /// The place drawn in the middle. Between two whole numbers the wheel is
    /// between two drinks.
    @State private var drawn = 0.0
    /// Where the wheel was when a finger began to drag it.
    @State private var dragOrigin: Int?
    /// This finger has turned the page already.
    @State private var hasSwiped = false
    @State private var touch = TouchLog()
    @GestureState private var isDragging = false
    @FocusState private var hasCrown: Bool

    @Environment(\.watchLayout) private var layout
    @Environment(\.watchStrings) private var strings
    @Environment(\.isDimmed) private var isDimmed
    @Environment(\.accessibilityReduceMotion) private var isMotionReduced

    /// How far the crown can go in one direction. The wheel has no end, and
    /// nobody gets here.
    private static let crownEnd = 7000.0

    var body: some View {
        ZStack {
            if !isDimmed {
                neighbours
            }
            button
        }
        .frame(maxWidth: .infinity)
        .frame(height: layout.wheelHeight)
        .clipped()
        .contentShape(Rectangle())
        .simultaneousGesture(drag)
        .focusable(isFront)
        .focused($hasCrown)
        .focusEffectDisabled()
        .digitalCrownRotation(
            detent: crown,
            from: -WheelView.crownEnd,
            through: WheelView.crownEnd,
            by: 1,
            sensitivity: .low,
            isContinuous: false,
            isHapticFeedbackEnabled: true,
            onChange: { event in follow(crownAt: event.offset) },
            onIdle: { settle() }
        )
        .digitalCrownAccessory(.hidden)
        .task(id: Attention(isFront: isFront, isDimmed: isDimmed)) { await takeCrown() }
        .onAppear { drawn = Double(place) }
        .onChange(of: place) { settleIfFar() }
        .onChange(of: isDragging) { _, isStillDragging in
            // Also when something else took the gesture over, which ends it
            // without a word.
            if !isStillDragging {
                dragOrigin = nil
                hasSwiped = false
                settle()
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(strings.addDrink)
        // A swipe up or down speaks the value and not the label.
        .accessibilityValue("\(strings.name(of: selected)), \(strings.serving(serving(of: selected)))")
        .accessibilityAddTraits(.isButton)
        .accessibilityAdjustableAction { direction in
            switch direction {
            case .increment: model.turn(by: 1)
            case .decrement: model.turn(by: -1)
            @unknown default: break
            }
        }
        .accessibilityAction { model.log() }
        .accessibilityIdentifier("wheel")
    }

    private var place: Int { model.wheel.position }

    private var selected: DrinkKey { model.wheel.selected }

    private func serving(of drink: DrinkKey) -> DrinkServing { model.serving(for: drink) }

    // MARK: - Rows

    /// More than can be seen, because a turn can be drawn from up to three
    /// drinks away.
    private var places: [Int] { Array((place - 3) ... (place + 3)) }

    private func distance(_ place: Int) -> Double {
        Double(place) - (isMotionReduced ? Double(self.place) : drawn)
    }

    /// The rows of the wheel, one over the other. With Reduce Motion every turn
    /// is a new set of them that fades in where the old one was.
    private func rows(@ViewBuilder _ row: @escaping (Int) -> some View) -> some View {
        let turn = isMotionReduced ? place : 0
        return ZStack {
            ZStack {
                ForEach(places, id: \.self) { row($0).transition(.identity) }
            }
            .id(turn)
            .transition(.opacity)
        }
        .animation(.easeInOut(duration: 0.2), value: turn)
    }

    /// The drinks above and below. They pass behind the button.
    private var neighbours: some View {
        ZStack {
            rows { place in
                let distance = distance(place)
                let drink = model.wheel.key(at: place)
                HStack(spacing: 9) {
                    DrinkPicture(drink: drink, size: layout.neighbourIcon)
                    Text(strings.name(of: drink))
                        .neue(16, .bold)
                        .fits()
                }
                .foregroundStyle(Theme.text.color)
                .padding(.horizontal, layout.buttonLeading)
                .offset(y: layout.rowOffset(distance))
                .opacity(0.6 * min(1, max(0, 2 - abs(distance))))
            }
            VStack(spacing: layout.buttonHeight) {
                turnArea(by: -1)
                turnArea(by: 1)
            }
        }
    }

    private func turnArea(by steps: Int) -> some View {
        Color.clear
            .contentShape(Rectangle())
            .onTapGesture {
                if !touch.wasDrag {
                    model.turn(by: steps)
                }
            }
    }

    private var button: some View {
        Button {
            if !touch.wasDrag, !isDragging || (dragOrigin == nil && !hasSwiped) {
                model.log()
            }
        } label: {
            ZStack {
                RoundedRectangle(cornerRadius: layout.buttonRadius)
                    .fill(isDimmed ? Theme.background.color : Theme.add.color)
                rows { place in
                    let distance = distance(place)
                    let drink = model.wheel.key(at: place)
                    ButtonContent(drink: drink, serving: serving(of: drink))
                        .offset(y: layout.rowOffset(distance))
                        .opacity(max(0, 1 - abs(distance)))
                }
                if isDimmed {
                    RoundedRectangle(cornerRadius: layout.buttonRadius)
                        .strokeBorder(Theme.border.color, lineWidth: layout.outline)
                } else {
                    PlusMark()
                        .padding(.trailing, layout.buttonTrailing)
                        .padding(.top, layout.isLargeText ? layout.buttonTrailing : 0)
                        .frame(
                            maxWidth: .infinity,
                            maxHeight: .infinity,
                            alignment: layout.isLargeText ? .topTrailing : .trailing
                        )
                }
            }
            .foregroundStyle(isDimmed ? Theme.text.color : Theme.dark.color)
            .clipShape(RoundedRectangle(cornerRadius: layout.buttonRadius))
            .contentShape(RoundedRectangle(cornerRadius: layout.buttonRadius))
        }
        .buttonStyle(PressStyle())
        .doubleTapPresses(isEnabled: isFront && !isDimmed)
        .frame(height: layout.buttonHeight)
        .padding(.horizontal, layout.buttonInset)
    }

    // MARK: - The crown

    private struct Attention: Equatable {
        let isFront: Bool
        let isDimmed: Bool
    }

    /// Without focus the crown does nothing, and nothing says so. The page
    /// change or the closing sheet can take it once more while it settles, so
    /// it is asked for twice.
    private func takeCrown() async {
        guard isFront, !isDimmed else {
            return
        }
        hasCrown = true
        try? await Task.sleep(for: .milliseconds(350))
        guard !Task.isCancelled else {
            return
        }
        hasCrown = true
    }

    /// Turned up, the crown goes to the drink above, as in a list.
    private var crown: Binding<Double> {
        Binding(
            get: { Double(-place) },
            set: { model.turn(to: -Int($0.rounded())) }
        )
    }

    private func follow(crownAt offset: Double) {
        let target = -offset
        guard dragOrigin == nil, abs(target - Double(place)) <= 1 else {
            return
        }
        drawn = target
    }

    // MARK: - The finger

    /// Starts early, or a short flick would count as a tap and log a drink. So
    /// early that the pages never get a swipe that begins here, and the wheel
    /// turns the page for them.
    private var drag: some Gesture {
        DragGesture(minimumDistance: layout.dragStart)
            .updating($isDragging) { _, isDragging, _ in isDragging = true }
            .onChanged { value in
                let moved = value.translation
                if dragOrigin == nil {
                    guard !hasSwiped, abs(moved.height) > abs(moved.width) else {
                        if abs(moved.width) > layout.swipeStart {
                            touch.noteDrag()
                            swipe(by: moved.width)
                        }
                        return
                    }
                    dragOrigin = place
                }
                touch.noteDrag()
                turn(toDragged: moved.height)
            }
            .onEnded { value in
                guard dragOrigin != nil else {
                    if hasSwiped {
                        touch.noteDrag()
                    }
                    return
                }
                touch.noteDrag()
                turn(toFlicked: value.predictedEndTranslation.height)
                dragOrigin = nil
                settle()
            }
    }

    private func swipe(by width: CGFloat) {
        guard !hasSwiped else {
            return
        }
        hasSwiped = true
        if width < 0 {
            withAnimation { model.showDetails() }
        }
    }

    private func turn(toDragged height: CGFloat) {
        guard let dragOrigin else {
            return
        }
        let target = Double(dragOrigin) - Double(height / layout.dragPerDrink)
        drawn = target
        model.turn(by: Int(target.rounded()) - place)
    }

    /// A flick carries the wheel on, but not so far that nobody knows where.
    private func turn(toFlicked height: CGFloat) {
        guard let dragOrigin else {
            return
        }
        let target = Int((Double(dragOrigin) - Double(height / layout.dragPerDrink)).rounded())
        model.turn(by: min(2, max(-2, target - place)))
    }

    // MARK: - Coming to rest

    private func settle() {
        guard drawn != Double(place) else {
            return
        }
        withAnimation(.timingCurve(0.2, 0.8, 0.3, 1, duration: 0.2)) { drawn = Double(place) }
    }

    /// The crown and the finger have the wheel drawn already where it is. A tap
    /// and another device haven't.
    private func settleIfFar() {
        if dragOrigin == nil, abs(drawn - Double(place)) > 0.6 {
            settle()
        }
    }
}

/// Remembers a drag for the moment in which lifting the finger would still
/// count as a tap.
@MainActor
private final class TouchLog {
    private var lastDrag: Date?

    var wasDrag: Bool {
        guard let lastDrag else {
            return false
        }
        return Date().timeIntervalSince(lastDrag) < 0.25
    }

    func noteDrag() {
        lastDrag = Date()
    }
}

/// The drink, its name and the serving a tap logs.
private struct ButtonContent: View {
    let drink: DrinkKey
    let serving: DrinkServing

    @Environment(\.watchLayout) private var layout
    @Environment(\.watchStrings) private var strings

    var body: some View {
        Group {
            if layout.isLargeText {
                VStack(alignment: .leading, spacing: 2) {
                    picture
                        .frame(height: layout.plusCircle)
                    texts
                }
                .padding(.vertical, layout.buttonTrailing / 2)
                .padding(.trailing, layout.buttonTrailing)
            } else {
                HStack(spacing: layout.buttonGap) {
                    picture
                    texts
                }
                // Room for the plus, which doesn't turn with the drinks.
                .padding(.trailing, layout.buttonTrailing + layout.plusCircle + layout.buttonGap / 2)
            }
        }
        .padding(.leading, layout.buttonLeading)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    private var picture: some View {
        DrinkPicture(drink: drink, size: layout.buttonIcon)
    }

    private var texts: some View {
        let name = strings.name(of: drink)
        return VStack(alignment: .leading, spacing: 2) {
            Text(name)
                .neue(20, .bold)
                // One word on two lines would be broken in the middle.
                .fits(lines: name.contains(" ") ? 2 : 1, downTo: 0.5)
                .layoutPriority(1)
            Text(strings.serving(serving))
                .neue(13)
                .fits(downTo: 0.5)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct PlusMark: View {
    @Environment(\.watchLayout) private var layout

    var body: some View {
        PictureView(picture: .plus, size: layout.plusGlyph)
            .foregroundStyle(Theme.add.color)
            .frame(width: layout.plusCircle, height: layout.plusCircle)
            .background(Theme.dark.color, in: Circle())
    }
}

/// The whole button gives way under the finger.
struct PressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.955 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

private extension View {
    /// Double tap, the fingers of the watch hand touching twice, presses this.
    /// watchOS 11 and up, on the watches that can feel it.
    @ViewBuilder
    func doubleTapPresses(isEnabled: Bool) -> some View {
        if #available(watchOS 11.0, *) {
            handGestureShortcut(.primaryAction, isEnabled: isEnabled)
        } else {
            self
        }
    }
}
