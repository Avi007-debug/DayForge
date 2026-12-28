package com.dayforge.app

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.asin
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin

/** The website's alarm sounds, made the same way (src/lib/sounds.ts), played on the phone's alarm volume. */
class AlarmSound(name: String, volume: Int) {
    private class Tone(val start: Double, val freq: Double, val length: Double, val gain: Double)
    private enum class Wave { SINE, SQUARE, TRIANGLE }

    private val rising = name == "rise"
    private val track: AudioTrack

    init {
        val (seconds, wave, tones) = when (name) {
            "bell" -> Triple(2.0, Wave.SINE, listOf(660.0 to .5, 1320.0 to .25, 1980.0 to .12, 2640.0 to .08).map { (f, g) -> Tone(0.0, f, 1.8, g) })
            "pulse" -> Triple(1.0, Wave.SQUARE, listOf(0.0, .14, .28).map { Tone(it, 940.0, .1, .35) })
            "rise" -> Triple(1.8, Wave.TRIANGLE, listOf(523.0, 659.0, 784.0, 1047.0).mapIndexed { i, f -> Tone(i * .2, f, .5, .6) })
            else -> Triple(1.6, Wave.SINE, listOf(0.0, .32, .64).flatMapIndexed { i, at -> listOf(1180.0 to .5, 2740.0 to .28, 4390.0 to .16).map { (f, g) -> Tone(at, f * if (i == 2) 1.12 else 1.0, .7, g) } })
        }
        val mix = DoubleArray((seconds * RATE).toInt())
        for (t in tones) {
            val from = (t.start * RATE).toInt()
            for (i in 0 until min((t.length * RATE).toInt(), mix.size - from)) {
                val s = i.toDouble() / RATE
                // A quick exponential attack, then an exponential fade.
                val envelope = if (s < ATTACK) FLOOR * (t.gain / FLOOR).pow(s / ATTACK) else t.gain * (FLOOR / t.gain).pow((s - ATTACK) / (t.length - ATTACK))
                val sine = sin(2 * PI * t.freq * s)
                mix[from + i] += envelope * when (wave) { Wave.SINE -> sine; Wave.SQUARE -> if (sine >= 0) 1.0 else -1.0; Wave.TRIANGLE -> asin(sine) * 2 / PI }
            }
        }
        // Use the full range, so that the phone's own alarm volume decides how loud it gets.
        val scale = (volume / 100.0).pow(1.5) * .95 / mix.maxOf { abs(it) }
        val pcm = ShortArray(mix.size) { (mix[it] * scale * Short.MAX_VALUE).toInt().toShort() }
        track = AudioTrack.Builder()
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
            .setAudioFormat(AudioFormat.Builder().setSampleRate(RATE).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(pcm.size * 2).build()
        track.write(pcm, 0, pcm.size)
        track.setLoopPoints(0, pcm.size, -1)
    }

    fun play() { if (rising) level(0); track.play() }
    /** "Slow rise" starts quiet and reaches full volume in about 20 seconds. */
    fun level(seconds: Int) { if (rising) track.setVolume(min(1f, .2f + seconds * .04f)) }
    fun stop() { runCatching { track.stop() }; track.release() }

    private companion object { const val RATE = 44100; const val ATTACK = .008; const val FLOOR = .0001 }
}
