// The Engine's calls, added a topic at a time. `addToEngine(topic, calls)` throws on a name added twice or a topic not in `topics`, and `publish` gets the
// whole object once every topic of `topics` has added its own, so a page whose topic file failed has no `engine`.
// eslint-disable-next-line no-unused-vars -- a global engine_bridge.js calls
function engineCalls (topics, publish) {
  const engine = {}
  const waiting = new Set(topics)
  return {
    engine,
    addToEngine (topic, calls) {
      // A topic left out of the list would be published without.
      if (!topics.includes(topic)) {
        throw new Error(`the Engine lists no topic ${topic}`)
      }
      // Descriptors, so a getter stays one.
      const added = Object.getOwnPropertyDescriptors(calls)
      const twice = Object.keys(added).find((name) => Object.hasOwn(engine, name))
      if (twice !== undefined) {
        throw new Error(`engine.${twice} is added twice`)
      }
      Object.defineProperties(engine, added)
      if (waiting.delete(topic) && waiting.size === 0) {
        publish(engine)
      }
    }
  }
}
