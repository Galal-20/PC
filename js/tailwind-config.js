// Tailwind CDN configuration (must load right after the Tailwind CDN script)
tailwind.config = {
    darkMode: 'class',
    theme: {
        extend: {
            fontFamily: {
                arabic: ['Cairo', 'sans-serif'],
                english: ['Plus Jakarta Sans', 'sans-serif'],
            },
            colors: {
                corc: {
                    blue: '#0056b3',
                    navy: '#0a2540',
                    amber: '#f59e0b',
                    red: '#dc2626',
                    light: '#f0f6ff'
                }
            },
            animation: {
                'float': 'float 6s ease-in-out infinite',
                'pulse-slow': 'pulse 4s cubic-bezier(0.4, 0, 0.6, 1) infinite',
                'slide-up': 'slideUp 0.5s ease-out forwards',
                'fade-in': 'fadeIn 0.3s ease-out forwards',
            },
            keyframes: {
                float: {
                    '0%, 100%': { transform: 'translateY(0px)' },
                    '50%': { transform: 'translateY(-12px)' },
                },
                slideUp: {
                    '0%': { opacity: '0', transform: 'translateY(24px)' },
                    '100%': { opacity: '1', transform: 'translateY(0)' },
                },
                fadeIn: {
                    '0%': { opacity: '0' },
                    '100%': { opacity: '1' },
                }
            }
        }
    }
}
