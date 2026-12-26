import Foundation

/// One change waiting to reach the server, as ``SessionSyncEngine`` keeps it.
///
/// `id` travels as the request's `Idempotency-Key`. It never changes while the
/// write waits, so a write that was sent and never answered can be sent again
/// and the server answers from its record.
public struct QueuedWrite: Codable, Equatable, Identifiable, Sendable {
    /// What the write does.
    public enum Change: Equatable, Sendable {
        /// One op on a schema 2 session.
        case op(SessionOp)
        /// Discard the session.
        case discard
    }

    /// The write's `Idempotency-Key`. An op's own `opId`.
    public let id: String

    /// The session the write is about.
    public let sessionId: String

    public let change: Change

    public init(op: SessionOp) {
        id = op.opId
        sessionId = op.sessionId
        change = .op(op)
    }

    public init(discarding sessionId: String, id: String = PushID.generate()) {
        self.id = id
        self.sessionId = sessionId
        change = .discard
    }

    /// The op, when this write is one.
    public var op: SessionOp? {
        guard case let .op(op) = change else {
            return nil
        }
        return op
    }

    /// Whether this write is an op of `type`.
    func isOp(_ type: SessionOp.OpType) -> Bool {
        op?.type == type.rawValue
    }

    /// Whether sending this makes its session the user's live one, which closes
    /// any other they have.
    var startsLiveSession: Bool {
        isOp(.start) && op?.payload.type != SessionType.edit.rawValue
    }

    private enum CodingKeys: String, CodingKey {
        case id, sessionId, op, discard
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(String.self, forKey: .id)
        sessionId = try container.decode(String.self, forKey: .sessionId)
        if let op = try container.decodeIfPresent(SessionOp.self, forKey: .op) {
            change = .op(op)
        } else if try container.decodeIfPresent(Bool.self, forKey: .discard) == true {
            change = .discard
        } else {
            throw DecodingError.dataCorrupted(
                DecodingError.Context(
                    codingPath: decoder.codingPath,
                    debugDescription: "A queued write names no change"
                )
            )
        }
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(id, forKey: .id)
        try container.encode(sessionId, forKey: .sessionId)
        switch change {
        case let .op(op):
            try container.encode(op, forKey: .op)
        case .discard:
            try container.encode(true, forKey: .discard)
        }
    }
}
