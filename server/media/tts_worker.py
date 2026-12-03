#!/usr/bin/env python3
import argparse
import asyncio
import edge_tts


def parse_args():
    parser = argparse.ArgumentParser()
    parser.add_argument("--text", required=True)
    parser.add_argument("--voice", default="ar-SA-HamedNeural")
    parser.add_argument("--rate", default="+0%")
    parser.add_argument("--output", required=True)
    return parser.parse_args()


async def main():
    args = parse_args()
    communicate = edge_tts.Communicate(args.text, args.voice, rate=args.rate)
    await communicate.save(args.output)


if __name__ == "__main__":
    asyncio.run(main())
