from pathlib import Path
import re
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'src'))
from inline import History, Renderer

HEADER = b'\x1b[1;24r\x1b[24;1H'
END = b'\x1b[r\x1b[27;3H'
BULLET = '\x1b[2m• \x1b[22m'.encode()


def region(*lines):
    return HEADER + b''.join(b'\r\n\x1b[K' + line + b'\x1b[0m' for line in lines) + END


class HistoryTests(unittest.TestCase):
    def test_fragmentation(self):
        message = region(BULLET + b'Inline $x^2$', b'  next line')
        message = message.replace(b'24;1H', b'1;1H')
        for n in range(1, len(message)+1):
            calls = []
            history = History(lambda text: calls.append(text))
            data = b''.join(history.feed(message[i:i+n]) for i in range(0,len(message),n))
            self.assertEqual(data + history.flush(), message)
            self.assertEqual(calls, ['Inline $x^2$'], n)

    def test_input_and_code_are_untouched(self):
        data = (b'\x1b[23;1H  $input$' + region(b'  \x1b[32m$source$', b'  text',
                '› $prompt$'.encode(), b'  $10 to $20'))
        history = History(lambda text: self.fail(text))
        self.assertEqual(history.feed(data) + history.flush(), data)

    def test_stream(self):
        calls = []
        def render(text):
            calls.append(text)
            return [b'first', b'second', b'third']
        h = History(render)
        for line in (b'  \\[', b'  \\frac12'):
            self.assertEqual(h.feed(region(line)), region(line))
        data = h.feed(region(b'  \\]'))
        self.assertEqual(calls, ['\\[\n\\frac12\n\\]'])
        self.assertIn(b'\x1b[2A', data)
        self.assertIn(b'third', data)
        self.assertTrue(data.endswith(END))

    @patch('inline.window', return_value=(35, 100, 1200, 840))
    def test_kitty_graphics(self, _):
        renderer = Renderer()
        self.addCleanup(renderer.close)
        h = History(renderer)
        response = h.feed(region(BULLET + b'$$\\frac{1}{2}$$'))
        rows = int(re.search(rb',r=(\d+)', response)[1])
        self.assertGreater(rows, 1)
        self.assertEqual(response.count(b'\r\n'), rows)
        self.assertIn(b'U=1', response)
        self.assertIn('\U0010eeee'.encode(), response)
        self.assertNotIn(b'\x1b[0m', response.split(b'\x1b_G')[1].rsplit(b'\x1b[0m',1)[0])
        invalid = region(b'  $\\doesnotexist{x}$')
        self.assertEqual(h.feed(invalid), invalid)
